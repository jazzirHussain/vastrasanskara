import { useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  NumberInput,
  Radio,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useAuth } from '../../auth/AuthContext.js';
import { addDaysYmd } from '@vs/shared/fy.js';
import { todayYmd } from '../../components/DateLabel.jsx';
import { PhotoUploads } from '../../components/PhotoUploads.jsx';
import { useVendors, useWorkers } from '../workshop/workshopApi.js';
import { canUseMaterials } from '../stock/GarmentMaterials.jsx';
import { MaterialsUsed, plannedItems } from '../stock/MaterialsUsed.jsx';
import { showQty } from '../stock/qty.js';
import { useGarmentsMaterials } from '../stock/stockApi.js';
import { useStageAction } from './ordersApi.js';
import { actingStage, actionLabel, reworkTargets, skipToTargets, stageName } from './stageSteps.js';

const WITH_WORKERS = new Set(['start', 'complete', 'qc_pass', 'qc_fail', 'rework', 'alteration']);
const WITH_PHOTOS = new Set(['start', 'complete', 'qc_pass', 'qc_fail', 'rework', 'alteration', 'sent_to_vendor', 'returned_from_vendor', 'skip', 'skip_to']);
const WITH_REASON = new Set(['skip', 'skip_to', 'rejected']);
const REWORK = new Set(['qc_fail', 'rework']);
const CHARGEABLE = new Set(['qc_fail', 'rework', 'alteration']);

const RESOLUTIONS = [
  ['refund', 'Refund the client'],
  ['remake', 'Make it again'],
  ['write_off', 'Write it off'],
];

const keysOf = (photos) => photos.map((p) => p.key ?? p);

/** "Only 1.5 m of Red silk is in stock. …" from a STOCK_INSUFFICIENT error, with the unit when the item is known. */
function shortageMessage(details, items) {
  const unit = items.find((it) => it.stockItemId === details?.stockItemId)?.usageUnit;
  const free = Number.isSafeInteger(details?.free) ? showQty(details.free, unit) : 'too little';
  return `Only ${free} of ${details?.name ?? 'this material'} is in stock. Receive the delivery first or change the quantity.`;
}

/**
 * Records one stage action on `garments` (one, or several at the same stage from the
 * production board), asking only for what the action needs. `onDone` runs after it is saved.
 */
export function StageActionDialog({ action, garments, onClose, onDone }) {
  const { can } = useAuth();
  const [first] = garments;
  const run = useStageAction();
  const workers = useWorkers({ active: true });
  const vendors = useVendors({ active: true });
  // Completing (or skipping) Materials ready uses the garments' planned materials.
  const materialsStep = (action === 'complete' || action === 'skip' || action === 'skip_to') && actingStage(first, action) === 'materials_ready' && canUseMaterials(can);
  const materialCards = useGarmentsMaterials(materialsStep ? garments.map((g) => g.id) : []);
  const [materialsUsed, setMaterialsUsed] = useState([]);
  const [form, setForm] = useState({
    workerIds: [],
    remarks: '',
    photos: [],
    reason: '',
    reworkStage: '',
    targetStage: '',
    vendorId: '',
    dueBackDate: '',
    readyBy: addDaysYmd(todayYmd(), 7),
    resolution: 'refund',
    chargeable: false,
    charge: '',
  });
  const [missing, setMissing] = useState({});
  const set = (changes) => {
    run.reset();
    setForm((f) => ({ ...f, ...changes }));
  };
  const priced = CHARGEABLE.has(action) && form.chargeable && can('money.view');

  function check() {
    const issues = {};
    if (WITH_REASON.has(action) && !form.reason.trim()) issues.reason = 'Say why';
    if (action === 'skip_to' && !form.targetStage) issues.targetStage = 'Choose a stage to skip to';
    if (REWORK.has(action) && !form.reworkStage) issues.reworkStage = 'Choose the stage to rework';
    if (action === 'sent_to_vendor' && !form.vendorId) issues.vendorId = 'Choose a vendor';
    if (action === 'sent_to_vendor' && !form.dueBackDate) issues.dueBackDate = 'Choose the day it is due back';
    if (action === 'alteration' && !form.readyBy) issues.readyBy = 'Choose the day it will be ready';
    setMissing(issues);
    return Object.keys(issues).length === 0;
  }

  function body() {
    return {
      action,
      stage: actingStage(first, action),
      garments: garments.map(({ id, version }) => ({ id, version })),
      ...(WITH_WORKERS.has(action) && form.workerIds.length > 0 && { workerIds: form.workerIds }),
      ...(form.remarks.trim() && { remarks: form.remarks.trim() }),
      ...(form.photos.length > 0 && { photoKeys: keysOf(form.photos) }),
      ...(WITH_REASON.has(action) && { reason: form.reason.trim() }),
      ...(action === 'skip_to' && { targetStage: form.targetStage }),
      ...(REWORK.has(action) && { reworkStage: form.reworkStage }),
      ...(action === 'sent_to_vendor' && { vendorId: form.vendorId, dueBackDate: form.dueBackDate }),
      ...(action === 'alteration' && { readyBy: form.readyBy }),
      ...(action === 'rejected' && { resolution: form.resolution }),
      ...(CHARGEABLE.has(action) && { chargeable: form.chargeable }),
      ...(priced && form.charge !== '' && { chargeAmount: Math.round(Number(form.charge) * 100) }),
      ...(materialsStep && materialsUsed.length > 0 && { materialsUsed }),
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!check()) return;
    try {
      await run.mutateAsync(body());
      onDone?.();
      onClose();
    } catch {
      // Shown below from run.error.
    }
  }

  const subject = garments.length > 1 ? `${garments.length} garments` : first.garmentNo;

  return (
    <Modal opened onClose={onClose} title={`${action === 'skip_to' ? 'Skip to a later stage' : actionLabel(action, first)} · ${subject}`}>
      <form onSubmit={handleSubmit} noValidate>
        <Stack>
          {run.error && (
            <Alert color="red">
              <Group justify="space-between">
                {run.error.code === 'STOCK_INSUFFICIENT'
                  ? shortageMessage(run.error.details, plannedItems(materialCards.map((q) => q.data)))
                  : run.error.message}
                {run.error.code === 'CONFLICT' && (
                  <Button
                    size="xs"
                    variant="white"
                    onClick={() => {
                      run.refresh();
                      onClose();
                    }}
                  >
                    Reload
                  </Button>
                )}
              </Group>
            </Alert>
          )}
          {action === 'skip_to' && (
            <NativeSelect
              label="Skip to"
              value={form.targetStage}
              onChange={(e) => set({ targetStage: e.currentTarget.value })}
              data={[{ value: '', label: 'Choose a stage' }, ...skipToTargets(first).map((s) => ({ value: s, label: stageName(s) }))]}
              error={missing.targetStage}
            />
          )}
          {REWORK.has(action) && (
            <NativeSelect
              label="Send back to"
              value={form.reworkStage}
              onChange={(e) => set({ reworkStage: e.currentTarget.value })}
              data={[{ value: '', label: 'Choose a stage' }, ...reworkTargets(first).map((s) => ({ value: s, label: stageName(s) }))]}
              error={missing.reworkStage}
            />
          )}
          {action === 'sent_to_vendor' && (
            <>
              <NativeSelect
                label="Vendor"
                value={form.vendorId}
                onChange={(e) => set({ vendorId: e.currentTarget.value })}
                data={[{ value: '', label: 'Pick a vendor' }, ...(vendors.data?.items ?? []).map((v) => ({ value: v.id, label: v.name }))]}
                error={missing.vendorId}
              />
              <TextInput
                label="Due back"
                type="date"
                min={todayYmd()}
                value={form.dueBackDate}
                onChange={(e) => set({ dueBackDate: e.currentTarget.value })}
                error={missing.dueBackDate}
              />
            </>
          )}
          {action === 'alteration' && (
            <TextInput
              label="Ready by"
              description="When the client will get the altered garment"
              type="date"
              min={todayYmd()}
              value={form.readyBy}
              onChange={(e) => set({ readyBy: e.currentTarget.value })}
              error={missing.readyBy}
            />
          )}
          {WITH_REASON.has(action) && (
            <TextInput label="Reason" value={form.reason} onChange={(e) => set({ reason: e.currentTarget.value })} error={missing.reason} />
          )}
          {action === 'rejected' && (
            <Radio.Group label="What happens now" value={form.resolution} onChange={(resolution) => set({ resolution })}>
              <Stack gap={6} mt={4}>
                {RESOLUTIONS.map(([value, label]) => (
                  <Radio key={value} value={value} label={label} />
                ))}
              </Stack>
            </Radio.Group>
          )}
          {WITH_WORKERS.has(action) && (workers.data?.items.length ?? 0) > 0 && (
            <Checkbox.Group label="Who worked on it" value={form.workerIds} onChange={(workerIds) => set({ workerIds })}>
              <Group gap="sm" mt={4}>
                {workers.data.items.map((w) => (
                  <Checkbox key={w.id} value={w.id} label={w.name} />
                ))}
              </Group>
            </Checkbox.Group>
          )}
          {materialsStep && (
            <MaterialsUsed
              garments={garments}
              onChange={(used) => {
                run.reset();
                setMaterialsUsed(used);
              }}
            />
          )}
          <Textarea label="Remarks" autosize minRows={2} value={form.remarks} onChange={(e) => set({ remarks: e.currentTarget.value })} />
          {WITH_PHOTOS.has(action) && (
            <PhotoUploads value={form.photos} onChange={(photos) => set({ photos })} purpose="stage_photo" label="Add photos" />
          )}
          {CHARGEABLE.has(action) && (
            <>
              <Switch
                label="Charge the client"
                checked={form.chargeable}
                onChange={(e) => set({ chargeable: e.currentTarget.checked })}
              />
              {priced && (
                <NumberInput
                  label="Charge (₹)"
                  min={0}
                  decimalScale={2}
                  value={form.charge}
                  onChange={(charge) => set({ charge })}
                />
              )}
              {form.chargeable && !can('money.view') && (
                <Text size="sm" c="var(--vs-muted)">
                  The front desk sets the amount when billing.
                </Text>
              )}
            </>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={run.isPending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
