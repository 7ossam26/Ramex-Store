export type StockSummaryRow = {
  fabric_id: number;
  fabric_name_ar: string;
  fabric_code: string;
  color_id: number;
  color_name_ar: string;
  color_code: string;
  count_in_stock: number;
  count_reserved: number;
  count_sold: number;
  count_total: number;
  // «جاري الشحن» — on a طلبية, not yet accepted. Never part of the available counts.
  count_in_transit: number;
  weight_kg_in_stock: number;
  weight_kg_in_transit: number;
  avg_reference_price_per_unit: number;
  last_reference_price_per_unit: number;
  selling_price_egp: number;
  min_quantity_rolls: number;
};

export type Warehouse = 'shop' | 'factory' | 'damaged_shop';
export type RollStatus =
  | 'in_stock' | 'reserved' | 'sold' | 'damaged'
  | 'sample' | 'returned' | 'written_off'
  // «جاري الشحن» — in a طلبية; set by the shipment flow only, never editable.
  | 'in_transit';

export type ShipmentStatus =
  | 'draft' | 'pending_approval' | 'partial_approved'
  | 'approved' | 'rejected' | 'cancelled';
export type ShipmentLineStatus = 'pending' | 'accepted' | 'rejected';

export type Shipment = {
  id: number;
  shipment_no: string;
  created_by_user_id: number;
  submitted_at: string | null;
  reviewed_by_user_id: number | null;
  reviewed_at: string | null;
  status: ShipmentStatus;
  notes_ar: string | null;
  created_at: string;
  updated_at: string;
  /** Set only when the shipment fulfils a shop stock request (null for manual / legacy ones). */
  stock_request_id?: number | null;
  request_no?: string | null;
  /** List endpoint only. */
  line_count?: number;
  accepted_count?: number;
  pending_count?: number;
};

export type ShipmentLineDetail = {
  id: number;
  shipment_id: number;
  roll_id: number;
  status: ShipmentLineStatus;
  reject_reason_ar: string | null;
  fabric_id: number;
  fabric_name_ar: string;
  fabric_unit: FabricUnit;
  color_name_ar: string;
  color_code: string;
  weight_kg: string | null;
  length_m: string | null;
  reference_price_per_unit: string | null;
  internal_barcode: string;
  roll_status: string;
  /** Set on a pending line whose توب is no longer «جاري الشحن»: where it is now. */
  roll_issue_ar: string | null;
};

export type FactoryRollPick = {
  id: number;
  internal_barcode: string;
  weight_kg: string | null;
  length_m: string | null;
  fabric_unit: 'kg' | 'meter';
  fabric_id: number;
  color_id: number;
  fabric_name_ar: string;
  color_name_ar: string;
  color_code: string;
  fabric_code: string;
};

export type ShipmentWithLines = Shipment & { lines: ShipmentLineDetail[] };

export type DamageReasonCode =
  | 'damage_in_transit' | 'damage_in_shop' | 'damage_quality_defect'
  | 'loss_theft' | 'loss_misplaced' | 'inventory_discrepancy'
  | 'cutting_sample_loss' | 'other';
export type DamageDisposition = 'damaged_stock' | 'return_to_factory' | 'auto_writeoff';

export type DamageEvent = {
  id: number;
  roll_id: number;
  reason_code: DamageReasonCode;
  disposition: DamageDisposition;
  notes_ar: string | null;
  photo_path: string | null;
  valuation_egp: string;
  requires_approval: boolean;
  approved_by_user_id: number | null;
  approved_at: string | null;
  created_by_user_id: number;
  created_at: string;
};

export type StocktakeMode = 'roll_level' | 'aggregate';
export type StocktakeStatus = 'open' | 'completed' | 'cancelled';

export type Stocktake = {
  id: number;
  stocktake_no: string;
  mode: StocktakeMode;
  warehouse: Warehouse;
  created_by_user_id: number;
  started_at: string;
  completed_at: string | null;
  status: StocktakeStatus;
  notes_ar: string | null;
};

export type StocktakeLine = {
  id: number;
  stocktake_id: number;
  roll_id: number | null;
  fabric_id: number | null;
  color_id: number | null;
  expected_count: number | null;
  actual_count: number | null;
  expected_weight_kg: string | null;
  actual_weight_kg: string | null;
  variance: string | null;
  notes_ar: string | null;
  line_kind: 'expected' | 'unexpected';
  scanned_at: string | null;
  system_warehouse: Warehouse | null;
  system_status: RollStatus | null;
  expected_length_m: string | null;
  actual_length_m: string | null;
  resolution: StocktakeResolution | null;
  resolution_target_warehouse: Warehouse | null;
  resolution_notes_ar: string | null;
  resolved_by_user_id: number | null;
  resolved_at: string | null;
};

export type StocktakeResolutionAction =
  | 'transfer' | 'write_off' | 'adjust_quantity' | 'restore_to_stock' | 'keep_as_is';
export type StocktakeResolution = StocktakeResolutionAction | 'changed_during_count';
export type StocktakeIssue = 'missing' | 'unexpected' | 'quantity_diff';

/** A line joined with its توب / خامة / لون and the server-computed issue. */
export type StocktakeLineDetail = StocktakeLine & {
  internal_barcode: string | null;
  external_barcode: string | null;
  roll_sr_no: string | null;
  top_number: number | null;
  fabric_name_ar: string | null;
  fabric_unit: 'kg' | 'meter' | null;
  color_name_ar: string | null;
  color_code: string | null;
  current_status: RollStatus | null;
  current_warehouse: Warehouse | null;
  resolved_by_name_ar: string | null;
  issue: StocktakeIssue | null;
  qty_diff: number | null;
  allowed_actions: StocktakeResolutionAction[];
};

export type StocktakeWithLines = Stocktake & { lines: StocktakeLineDetail[] };

export type StocktakeListRow = Stocktake & {
  total_lines: number;
  scanned_lines: number;
  unexpected_lines: number;
  unresolved_count: number;
};

export type ResolveStocktakeItem = {
  line_id: number;
  action: StocktakeResolutionAction;
  target_warehouse?: Warehouse;
  notes_ar?: string;
};

export type StockEventType =
  | 'factory_in' | 'shipment_out' | 'shipment_in' | 'shipment_reject_back'
  | 'adjustment' | 'damage' | 'loss_writeoff' | 'sample_set'
  | 'return_in' | 'sale_out' | 'reserve' | 'unreserve'
  | 'shop_to_factory_return';

export type StockMovement = {
  id: number;
  roll_id: number | null;
  entity_type: 'roll' | 'accessory';
  accessory_id: number | null;
  from_warehouse: Warehouse | null;
  to_warehouse: Warehouse | null;
  event_type: StockEventType;
  reference_type: string | null;
  reference_id: number | null;
  actor_user_id: number;
  notes_ar: string | null;
  created_at: string;
  internal_barcode: string;
  fabric_name_ar: string;
  color_name_ar: string;
};

/**
 * `/adjustments` rows cover both أتواب and اكسسوارات, so the joined names are
 * nullable — an accessory adjustment has no roll, fabric or color, and vice
 * versa. Distinct from `StockMovement`, whose enrichment is always present
 * because `/stock-movements` inner-joins rolls.
 */
export type AdjustmentRow = Omit<StockMovement, 'internal_barcode' | 'fabric_name_ar' | 'color_name_ar'> & {
  internal_barcode: string | null;
  fabric_name_ar: string | null;
  color_name_ar: string | null;
  accessory_name_ar: string | null;
};

export type CreateAdjustmentBody =
  | {
      entity_type: 'roll';
      roll_id: number;
      new_warehouse?: Warehouse;
      new_status?: RollStatus;
      new_weight_kg?: number;
      /** Metre-unit materials hold their quantity here, not in `new_weight_kg`. */
      new_length_m?: number;
      notes_ar: string;
    }
  | {
      entity_type: 'accessory';
      accessory_id: number;
      new_qty: number;
      notes_ar: string;
    };

export type FabricUnit = 'kg' | 'meter';
export type FabricCategory = 'main' | 'rib' | 'accessory';

export type Fabric = { id: number; code: string; name_ar: string; unit: FabricUnit; category: FabricCategory | null };
export type Color = { id: number; name_ar: string; code: string };

export type FabricFull = {
  id: number;
  code: string;
  name_ar: string;
  gsm: number | null;
  mad_m: number | null;
  width_cm: string;
  grade: string;
  notes: string | null;
  is_active: boolean;
  /** Set when the material was archived instead of deleted; null while active. */
  archived_at: string | null;
  unit: FabricUnit;
  category: FabricCategory | null;
  supplier_code: string | null;
  created_at: string;
  updated_at: string;
};

/** Which archived materials a fabrics listing should include. */
export type FabricArchivedFilter = 'true' | 'false' | 'all';

/**
 * Why a material cannot be erased — each is business history that would be
 * rewritten by deleting it.
 */
export type FabricBlocker =
  | 'rolls_total'
  | 'invoice_lines'
  | 'return_lines'
  | 'shipment_lines'
  | 'damage_events'
  | 'stocktake_lines';

/** What deleting a material would do, fetched before the user confirms. */
export type FabricUsage = {
  rolls_total: number;
  rolls_by_status: Partial<Record<RollStatus, number>>;
  lots: number;
  prices: number;
  stock_movements: number;
  invoice_lines: number;
  return_lines: number;
  shipment_lines: number;
  damage_events: number;
  stocktake_lines: number;
  blockers: FabricBlocker[];
  can_hard_delete: boolean;
};

export type DeleteFabricResult = {
  mode: 'deleted' | 'archived';
  usage: FabricUsage;
};

export type CreateFabricInput = {
  name_ar: string;
  width_cm: number;
  grade: string;
  notes?: string | null;
  unit: FabricUnit;
  category?: FabricCategory | null;
  supplier_code?: string | null;
  gsm?: number | null;
  mad_m?: number | null;
};

export type UpdateFabricInput = Partial<CreateFabricInput> & {
  is_active?: boolean;
  default_grade_id?: number | null;
  default_composition_id?: number | null;
  default_brand_id?: number | null;
  default_width_cm?: number | null;
};

// Tops batch (one-shot wizard) — input for POST /tops/batch
export type FabricRef =
  | { id: number }
  | {
      name_ar: string;
      width_cm: number;
      grade: string;
      notes?: string | null;
      unit?: FabricUnit;
      supplier_code?: string | null;
      gsm?: number | null;
      mad_m?: number | null;
    };

export type ColorRef =
  | { id: number }
  | { name_ar: string };

export type TopRollEntry = {
  color: ColorRef;
  weight_kg?: number;
  width_cm: number;
  length_m?: number | null;
  lot_id?: number | null;
  roll_sr_no?: string | null;
  order_no?: string | null;
  supplier_order_no?: string | null;
  top_number?: number | null;
  grade_id?: number | null;
  composition_id?: number | null;
  brand_id?: number | null;
};

export type CreateTopBatchInput = {
  fabric: FabricRef;
  rolls: TopRollEntry[];
};

export type CreatedTopRoll = {
  id: number;
  internal_barcode: string;
  fabric_id: number;
  color_id: number;
  lot_id: number | null;
  weight_kg: string | null;
  length_m: string | null;
  selling_price_egp: string | null;
  status: string;
  warehouse: string;
  fabric_code: string;
  fabric_name_ar: string;
  fabric_unit: FabricUnit;
  color_name_ar: string;
  color_code: string;
  lot_no: string | null;
};

export type Lot = {
  id: number;
  lot_no: string;
  fabric_id: number;
  color_id: number;
  notes_ar: string | null;
  fabric_code: string;
  fabric_name_ar: string;
  color_name_ar: string;
  color_code: string;
  created_at: string;
  updated_at: string;
};

export type CreateLotInput = {
  fabric_id: number;
  color_id: number;
  notes_ar?: string | null;
};

export type CreateTopBatchResult = {
  fabric: { id: number; code: string; name_ar: string };
  rolls: CreatedTopRoll[];
};
