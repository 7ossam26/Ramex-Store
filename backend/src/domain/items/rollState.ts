import type { Knex } from 'knex';
import { formatCairo } from '../../lib/datetime/cairo.js';
import { explainedError } from '../../lib/domainError.js';

const STATUS_AR: Record<string, string> = {
  in_stock: 'متاح',
  reserved: 'محجوز',
  sold: 'مباع',
  damaged: 'تالف',
  sample: 'عينة',
  returned: 'مرتجع',
  written_off: 'مشطوب',
  in_transit: 'جاري الشحن',
};

const WAREHOUSE_AR: Record<string, string> = {
  factory: 'مخزن المصنع',
  shop: 'مخزن المحل',
  damaged_shop: 'التالف بالمحل',
};

const SHIPMENT_STATUS_AR: Record<string, string> = {
  draft: 'مسودة',
  pending_approval: 'بانتظار مراجعة المحل',
};

export function rollStatusAr(status: string): string {
  return STATUS_AR[status] ?? status;
}

export function warehouseAr(warehouse: string): string {
  return WAREHOUSE_AR[warehouse] ?? warehouse;
}

/**
 * One Arabic sentence per توب saying where it is right now and why — its
 * status and warehouse, the invoice it was sold / reserved on, or the open
 * طلبية holding it. Used to explain a refused action instead of only naming
 * the barcode.
 */
export async function describeRolls(conn: Knex | Knex.Transaction, rollIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (rollIds.length === 0) return out;

  const rolls: Array<{ id: string; internal_barcode: string; status: string; warehouse: string }> =
    await conn('rolls').whereIn('id', rollIds).select('id', 'internal_barcode', 'status', 'warehouse');

  // Latest invoice line per توب (sold / reserved / returned all come from one).
  const invoices: Array<{ roll_id: string; invoice_no: string; created_at: Date }> = await conn
    .select(conn.raw('DISTINCT ON (il.roll_id) il.roll_id, i.invoice_no, i.created_at'))
    .from('invoice_lines as il')
    .join('invoices as i', 'i.id', 'il.invoice_id')
    .whereIn('il.roll_id', rollIds)
    .whereNot('i.status', 'cancelled')
    .orderBy([{ column: 'il.roll_id' }, { column: 'il.id', order: 'desc' }]);
  const invoiceByRoll = new Map(invoices.map((r) => [Number(r.roll_id), r]));

  const shipments: Array<{ roll_id: string; shipment_no: string; status: string }> = await conn
    .select(conn.raw('DISTINCT ON (sl.roll_id) sl.roll_id, s.shipment_no, s.status'))
    .from('shipment_lines as sl')
    .join('shipments as s', 's.id', 'sl.shipment_id')
    .whereIn('sl.roll_id', rollIds)
    .where('sl.status', 'pending')
    .whereIn('s.status', ['draft', 'pending_approval'])
    .orderBy([{ column: 'sl.roll_id' }, { column: 'sl.id', order: 'desc' }]);
  const shipmentByRoll = new Map(shipments.map((r) => [Number(r.roll_id), r]));

  for (const r of rolls) {
    const id = Number(r.id);
    let text = `${r.internal_barcode}: حالته الآن «${rollStatusAr(r.status)}» في ${warehouseAr(r.warehouse)}`;
    const inv = invoiceByRoll.get(id);
    if (inv && ['sold', 'reserved', 'returned'].includes(r.status)) {
      const verb = r.status === 'reserved' ? 'محجوز على' : r.status === 'returned' ? 'مرتجع من' : 'بيع على';
      text += ` — ${verb} الفاتورة ${inv.invoice_no} بتاريخ ${formatCairo(inv.created_at)}`;
    }
    const shp = shipmentByRoll.get(id);
    if (shp) text += ` — مضاف إلى الطلبية ${shp.shipment_no} (${SHIPMENT_STATUS_AR[shp.status] ?? shp.status})`;
    out.set(id, text);
  }
  return out;
}

/** The error for selling a توب that is not «متاح», saying where it is instead. */
export async function rollNotSellableError(conn: Knex | Knex.Transaction, roll: { id: number; status: string }): Promise<Error> {
  const details = [...(await describeRolls(conn, [roll.id])).values()];
  if (roll.status === 'in_transit') {
    return explainedError('ROLL_IN_TRANSIT', {
      details,
      hint: 'لا يمكن بيعه حتى يستلمه المحل من الطلبية أو يرفضه، أو يُزال من الطلبية إن كانت ما زالت مسودة.',
    });
  }
  return explainedError('ROLL_NOT_AVAILABLE', { details });
}
