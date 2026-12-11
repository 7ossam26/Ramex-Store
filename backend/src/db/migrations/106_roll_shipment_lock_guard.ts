import type { Knex } from 'knex';

/**
 * «جاري الشحن» enforced by the database.
 *
 * A توب on a pending line of an open طلبية (draft / pending_approval) must
 * stay `in_transit` in the factory until the shop reviews that line. The
 * services already refuse to sell / adjust / count such a توب, but SHP-2026-
 * 000161 showed what one missed path costs: its two أتواب were sold
 * factory_direct hours after it was sent (before the lock existed), and the
 * shop could never receive them. These deferred constraint triggers refuse to
 * COMMIT any transaction — from any code path, present or future — that
 * leaves such a توب in another state.
 *
 * Deferred, so a transaction may pass through an intermediate state (receive
 * moves the توب to the shop before flagging its line accepted) and is only
 * checked as a whole. The error carries SQLSTATE 23514 and constraint
 * chk_roll_locked_in_shipment; DETAIL is JSON (barcode, shipment_no, status,
 * warehouse) that the error handler turns into an Arabic explanation.
 *
 * up also clears legacy lines the guard would otherwise trip over (manual
 * طلبيات only — request-linked lines have request items that need the
 * service flow, and are closed from the review page instead):
 *  - draft: the line is removed, as «إزالة» would. Its توب is untouched.
 *  - pending_approval: the line is closed «مرفوض» with the reason, with no
 *    stock movement (the توب never reaches the shop); a طلبية left with no
 *    pending line gets its final status.
 * One audit row per line / طلبية.
 *
 * down drops the guard only. The cleared lines stay cleared — they described
 * stock that was already elsewhere — and their audit rows keep the history.
 */
const GUARD_FN = 'fn_check_roll_shipment_lock';
const CLEANUP_ACTION = 'guard_close_stale_shipment_line';

// Frozen copy: a migration must not change with later label edits.
const STATUS_AR: Record<string, string> = {
  in_stock: 'متاح', reserved: 'محجوز', sold: 'مباع', damaged: 'تالف',
  sample: 'عينة', returned: 'مرتجع', written_off: 'مشطوب',
};

export async function up(db: Knex): Promise<void> {
  // --- legacy cleanup -----------------------------------------------------
  const stale = await db.raw<{
    rows: Array<{ line_id: string; shipment_id: string; shipment_no: string; shipment_status: string; roll_id: string; internal_barcode: string; roll_status: string; warehouse: string }>;
  }>(`
    SELECT sl.id AS line_id, s.id AS shipment_id, s.shipment_no, s.status AS shipment_status,
           r.id AS roll_id, r.internal_barcode, r.status AS roll_status, r.warehouse
    FROM shipment_lines sl
    JOIN shipments s ON s.id = sl.shipment_id
    JOIN rolls r ON r.id = sl.roll_id
    WHERE sl.status = 'pending' AND s.status IN ('draft', 'pending_approval')
      AND s.stock_request_id IS NULL
      AND NOT (r.status = 'in_transit' AND r.warehouse = 'factory')
    ORDER BY sl.id
  `);

  for (const l of stale.rows) {
    const before = { status: 'pending', shipment_id: Number(l.shipment_id), shipment_no: l.shipment_no, roll_id: Number(l.roll_id), internal_barcode: l.internal_barcode, roll_status: l.roll_status, roll_warehouse: l.warehouse };
    if (l.shipment_status === 'draft') {
      await db('shipment_lines').where({ id: l.line_id }).delete();
      await db('audit_log').insert({
        user_id: null, action: CLEANUP_ACTION, entity: 'shipment_line', entity_id: String(l.line_id),
        before_json: JSON.stringify(before), after_json: JSON.stringify({ removed: true }), severity: 'medium',
      });
    } else {
      const reason = `أُغلق بدون حركة مخزون — التوب أصبح «${STATUS_AR[l.roll_status] ?? l.roll_status}» قبل استلام الطلبية`;
      await db('shipment_lines').where({ id: l.line_id }).update({ status: 'rejected', reject_reason_ar: reason, updated_at: db.fn.now() });
      await db('audit_log').insert({
        user_id: null, action: CLEANUP_ACTION, entity: 'shipment_line', entity_id: String(l.line_id),
        before_json: JSON.stringify(before), after_json: JSON.stringify({ status: 'rejected', reject_reason_ar: reason, closed_without_stock_move: true }), severity: 'high',
      });
    }
  }

  const reviewed = [...new Set(stale.rows.filter((l) => l.shipment_status === 'pending_approval').map((l) => Number(l.shipment_id)))];
  for (const shipmentId of reviewed) {
    const lines: Array<{ status: string }> = await db('shipment_lines').where({ shipment_id: shipmentId }).select('status');
    if (lines.length === 0 || lines.some((x) => x.status === 'pending')) continue;
    const accepted = lines.filter((x) => x.status === 'accepted').length;
    const rejected = lines.length - accepted;
    const finalStatus = rejected === 0 ? 'approved' : accepted === 0 ? 'rejected' : 'partial_approved';
    await db('shipments').where({ id: shipmentId }).update({ status: finalStatus, reviewed_at: db.fn.now(), updated_at: db.fn.now() });
    await db('audit_log').insert({
      user_id: null, action: 'finalize_shipment', entity: 'shipment', entity_id: String(shipmentId),
      before_json: JSON.stringify({ status: 'pending_approval' }),
      after_json: JSON.stringify({ status: finalStatus, accepted_count: accepted, rejected_count: rejected, by: CLEANUP_ACTION }),
      severity: 'high',
    });
  }

  // --- guard --------------------------------------------------------------
  await db.raw(`CREATE INDEX IF NOT EXISTS shipment_lines_roll_id_index ON shipment_lines (roll_id)`);

  await db.raw(`
    CREATE OR REPLACE FUNCTION ${GUARD_FN}() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE
      v_roll_id bigint;
      v_shipment_id bigint;
      v record;
    BEGIN
      IF TG_TABLE_NAME = 'rolls' THEN
        v_roll_id := NEW.id;
      ELSIF TG_TABLE_NAME = 'shipment_lines' THEN
        v_roll_id := NEW.roll_id;
      ELSE
        v_shipment_id := NEW.id;
      END IF;

      SELECT r.internal_barcode, r.status, r.warehouse, s.shipment_no INTO v
      FROM shipment_lines sl
      JOIN shipments s ON s.id = sl.shipment_id
      JOIN rolls r ON r.id = sl.roll_id
      WHERE sl.status = 'pending'
        AND s.status IN ('draft', 'pending_approval')
        AND (v_roll_id IS NULL OR sl.roll_id = v_roll_id)
        AND (v_shipment_id IS NULL OR sl.shipment_id = v_shipment_id)
        AND NOT (r.status = 'in_transit' AND r.warehouse = 'factory')
      LIMIT 1;

      IF FOUND THEN
        RAISE EXCEPTION 'roll % is on open shipment % and must stay in_transit in the factory (is %/%)',
            v.internal_barcode, v.shipment_no, v.status, v.warehouse
          USING ERRCODE = '23514',
                CONSTRAINT = 'chk_roll_locked_in_shipment',
                DETAIL = json_build_object(
                  'barcode', v.internal_barcode, 'shipment_no', v.shipment_no,
                  'status', v.status, 'warehouse', v.warehouse)::text;
      END IF;
      RETURN NULL;
    END;
    $$
  `);

  await db.raw(`
    CREATE CONSTRAINT TRIGGER trg_rolls_shipment_lock
    AFTER UPDATE OF status, warehouse ON rolls
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ${GUARD_FN}()
  `);
  await db.raw(`
    CREATE CONSTRAINT TRIGGER trg_shipment_lines_shipment_lock
    AFTER INSERT OR UPDATE OF status, roll_id ON shipment_lines
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ${GUARD_FN}()
  `);
  await db.raw(`
    CREATE CONSTRAINT TRIGGER trg_shipments_shipment_lock
    AFTER UPDATE OF status ON shipments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ${GUARD_FN}()
  `);
}

export async function down(db: Knex): Promise<void> {
  await db.raw(`DROP TRIGGER IF EXISTS trg_shipments_shipment_lock ON shipments`);
  await db.raw(`DROP TRIGGER IF EXISTS trg_shipment_lines_shipment_lock ON shipment_lines`);
  await db.raw(`DROP TRIGGER IF EXISTS trg_rolls_shipment_lock ON rolls`);
  await db.raw(`DROP FUNCTION IF EXISTS ${GUARD_FN}()`);
  await db.raw(`DROP INDEX IF EXISTS shipment_lines_roll_id_index`);
}
