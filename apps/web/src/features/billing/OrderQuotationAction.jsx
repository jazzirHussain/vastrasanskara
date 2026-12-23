import { useNavigate } from 'react-router-dom';
import { Alert, Button, Group } from '@mantine/core';
import { billErrorMessage } from '../../lib/errorMessages.js';
import { useCreateBillFromOrder } from './billingApi.js';

/**
 * For a designer taking the order: opens its quotation, or makes one from what is not yet billed.
 * The bills themselves are not shown to designers, so this is the only billing action they get.
 */
export function OrderQuotationAction({ order }) {
  const navigate = useNavigate();
  const create = useCreateBillFromOrder();
  return (
    <Group gap="sm" mb="md">
      <Button size="md" loading={create.isPending} onClick={() => create.mutate(order.id, { onSuccess: (invoice) => navigate(`/bills/${invoice.id}`) })}>
        Create or open quotation
      </Button>
      {create.error && <Alert color="red">{billErrorMessage(create.error)}</Alert>}
    </Group>
  );
}
