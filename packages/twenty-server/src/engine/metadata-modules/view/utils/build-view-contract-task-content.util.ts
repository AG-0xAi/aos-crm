import { assertUnreachable, isDefined } from 'twenty-shared/utils';

import { ViewContractStatus } from 'src/engine/metadata-modules/view/enums/view-contract-status.enum';
import { type ViewContractRow } from 'src/engine/metadata-modules/view/types/view-contract-row.type';
import { buildUndeclaredViewContractTaskTitle } from 'src/engine/metadata-modules/view/utils/build-undeclared-view-contract-task-title.util';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

const MISSING_ITEM_LABELS: Record<string, string> = {
  purpose: 'para qué sirve',
  universe: 'qué registros muestra',
  fieldSources: 'el origen de cada campo',
  events: 'los eventos',
  responsible: 'quién la mantiene al día',
  ownerWorkspaceMemberId: 'el propietario',
};

const quote = (values: string[]): string =>
  values.map((value) => `«${value}»`).join(', ');

type ViewContractTaskContentArgs = {
  view: { id: string; name: string };
  contract: Pick<
    ViewContractRow,
    | 'status'
    | 'statusChangedAt'
    | 'lastDataChangeAt'
    | 'expectedFreshnessDays'
    | 'expiresOn'
  >;
  missingItems: string[];
  missingTriggers: string[];
  missingResponsible?: string;
  selectWarnings: string[];
  isArchivingEnabled: boolean;
  archiveWarningDate: string | null;
  isExpired: boolean;
};

const buildSelectWarningContent = (viewName: string) => ({
  title: `Revisa la vista «${viewName}»: han cambiado las opciones de un campo que usa`,
  lines: [],
});

const buildStatusContent = ({
  view,
  contract,
  missingItems,
  missingTriggers,
  missingResponsible,
  isArchivingEnabled,
  archiveWarningDate,
  isExpired,
}: ViewContractTaskContentArgs): { title: string; lines: string[] } => {
  switch (contract.status) {
    case ViewContractStatus.INCOMPLETE: {
      // A trigger was activated since the last check, which will make it VALID
      if (
        missingItems.length === 0 &&
        missingTriggers.length === 0 &&
        !isDefined(missingResponsible)
      ) {
        return buildSelectWarningContent(view.name);
      }

      const archiveLines =
        isArchivingEnabled && archiveWarningDate !== null
          ? [`Si sigue así, la vista se archivará el ${archiveWarningDate}.`]
          : [];

      if (missingItems.length > 0) {
        return {
          title: buildUndeclaredViewContractTaskTitle({
            viewName: view.name,
            isArchivingEnabled,
          }),
          lines: [
            `Falta por declarar: ${missingItems.map((item) => MISSING_ITEM_LABELS[item] ?? item).join(', ')}.`,
            ...archiveLines,
          ],
        };
      }

      const problem = isDefined(missingResponsible)
        ? `el responsable «${missingResponsible}» ya no existe`
        : `sin disparador activo para ${missingTriggers.join(', ')}`;

      return {
        title: `Completa el contrato de la vista «${view.name}»: ${problem}`,
        lines: [
          ...(isDefined(missingResponsible)
            ? [`El responsable «${missingResponsible}» ya no existe.`]
            : []),
          ...(missingTriggers.length > 0
            ? [`Sin disparador activo para ${quote(missingTriggers)}.`]
            : []),
          ...archiveLines,
        ],
      };
    }
    case ViewContractStatus.STALE: {
      const lastDataChangeAt = contract.lastDataChangeAt ?? new Date(0);
      const staleSince = contract.statusChangedAt ?? new Date();
      const days = Math.floor(
        (staleSince.getTime() - lastDataChangeAt.getTime()) / DAY_IN_MS,
      );

      return {
        title: `Revisa la vista «${view.name}»: ${days} días sin cambios en sus datos`,
        lines: [
          `El ${staleSince.toISOString().slice(0, 10)} llevaba ${days} días sin cambios. El contrato espera uno cada ${contract.expectedFreshnessDays} días como máximo.`,
          `Último cambio: ${lastDataChangeAt.toISOString().slice(0, 10)}.`,
        ],
      };
    }
    case ViewContractStatus.ARCHIVED:
      return {
        title: `La vista «${view.name}» se ha archivado: declara su contrato para recuperarla`,
        lines: [
          isExpired
            ? `Su contrato caducó el ${contract.expiresOn}.`
            : 'Su contrato llevaba demasiado tiempo incompleto.',
          'Ya no aparece en la lista del equipo, pero no se ha borrado. Para recuperarla, declara su contrato y vuelve a publicarla en la misma operación.',
          ...(isExpired
            ? [
                'Cambia la fecha de caducidad (expiresOn) por una que no haya pasado, o quítala: con la fecha actual no se podrá publicar.',
              ]
            : []),
        ],
      };
    case ViewContractStatus.VALID:
      return buildSelectWarningContent(view.name);
    default:
      return assertUnreachable(contract.status);
  }
};

export const buildViewContractTaskContent = (
  args: ViewContractTaskContentArgs,
): { title: string; body: string } => {
  const { title, lines } = buildStatusContent(args);

  return {
    title,
    body: [
      `Vista «${args.view.name}» (${args.view.id}).`,
      ...lines,
      ...args.selectWarnings,
    ].join('\n\n'),
  };
};
