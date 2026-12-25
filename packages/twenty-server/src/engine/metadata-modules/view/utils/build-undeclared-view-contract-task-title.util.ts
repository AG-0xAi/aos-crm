export const buildUndeclaredViewContractTaskTitle = ({
  viewName,
  isArchivingEnabled,
}: {
  viewName: string;
  isArchivingEnabled: boolean;
}): string =>
  isArchivingEnabled
    ? `Esta vista no tiene contrato: decláralo o se archivará («${viewName}»)`
    : `Esta vista no tiene contrato: decláralo («${viewName}»)`;
