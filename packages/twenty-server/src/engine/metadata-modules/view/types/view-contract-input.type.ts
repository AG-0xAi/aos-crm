import { type z } from 'zod';

import { type viewContractInputSchema } from 'src/engine/metadata-modules/view/schemas/view-contract-input.schema';

export type ViewContractInput = z.infer<typeof viewContractInputSchema>;
