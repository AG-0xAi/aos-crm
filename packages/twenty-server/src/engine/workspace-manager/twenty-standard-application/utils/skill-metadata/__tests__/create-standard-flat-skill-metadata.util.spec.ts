import { STANDARD_SKILL } from 'src/engine/workspace-manager/twenty-standard-application/constants/standard-skill.constant';
import { computeTwentyStandardApplicationAllFlatEntityMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/twenty-standard-application-all-flat-entity-maps.constant';

const WORKSPACE_ID = '20202020-0000-0000-0000-000000000001';
const STANDARD_APPLICATION_ID = '20202020-0000-0000-0000-0000000000a1';

describe('betty-guia standard skill', () => {
  const { allFlatEntityMaps } =
    computeTwentyStandardApplicationAllFlatEntityMaps({
      now: '2026-01-01T00:00:00.000Z',
      workspaceId: WORKSPACE_ID,
      twentyStandardApplicationId: STANDARD_APPLICATION_ID,
    });

  const bettyGuia =
    allFlatEntityMaps.flatSkillMaps.byUniversalIdentifier[
      STANDARD_SKILL['betty-guia'].universalIdentifier
    ];

  it('is present in the standard skill set, titled "Conóceme"', () => {
    expect(bettyGuia).toBeDefined();
    expect(bettyGuia?.name).toBe('betty-guia');
    expect(bettyGuia?.label).toBe('Conóceme');
    expect(bettyGuia?.isSystem).toBe(true);
  });

  it('tells the assistant to look for the profile note first', () => {
    expect(bettyGuia?.content).toContain('Mi perfil de trabajo con Betty');
  });

  it('requires consent before building or saving', () => {
    expect(bettyGuia?.content.toLowerCase()).toContain('consentimiento');
    expect(bettyGuia?.content).toContain('pide permiso');
  });

  it('tells the assistant to call search_use_cases', () => {
    expect(bettyGuia?.content).toContain('search_use_cases');
  });

  it('offers the Finanzas template only when list_templates shows it, and installs only on consent', () => {
    const content = bettyGuia?.content ?? '';

    expect(content).toContain('list_templates');
    expect(content).toContain('Organizar mis cuentas y finanzas personales');
    expect(content).toContain('quiero llevar mis gastos');
    expect(content).toContain('registra esta compra');
    expect(content).toContain('ayúdame a organizar mis finanzas');
    expect(content).toContain('Si no aparece, nunca la ofrezcas');
    expect(content).toContain('install_template');
    expect(content).toContain('consentimiento explícito');
  });
});

describe('betty-guia opening and explore pointer', () => {
  const { allFlatEntityMaps } =
    computeTwentyStandardApplicationAllFlatEntityMaps({
      now: '2026-01-01T00:00:00.000Z',
      workspaceId: WORKSPACE_ID,
      twentyStandardApplicationId: STANDARD_APPLICATION_ID,
    });

  const content =
    allFlatEntityMaps.flatSkillMaps.byUniversalIdentifier[
      STANDARD_SKILL['betty-guia'].universalIdentifier
    ]?.content ?? '';

  it('keeps the greeting opening and the interview rules', () => {
    expect(content).toContain('## Antes de empezar');
    expect(content).toContain('- Saluda a la persona por su nombre.');
    expect(content).toContain('- Haz una sola pregunta a la vez.');
    expect(content).toContain('## Plantillas listas para usar');
  });

  it('points to «¿Qué puedes hacer?» inside Proponer caminos', () => {
    const section = content.split('## Proponer caminos')[1].split('\n## ')[0];

    expect(section).toContain('¿Qué puedes hacer?');
  });
});

describe('betty-explorar standard skill', () => {
  const { allFlatEntityMaps } =
    computeTwentyStandardApplicationAllFlatEntityMaps({
      now: '2026-01-01T00:00:00.000Z',
      workspaceId: WORKSPACE_ID,
      twentyStandardApplicationId: STANDARD_APPLICATION_ID,
    });

  const skill =
    allFlatEntityMaps.flatSkillMaps.byUniversalIdentifier[
      STANDARD_SKILL['betty-explorar'].universalIdentifier
    ];

  it('is present, titled "Qué puedo hacer con Betty"', () => {
    expect(skill?.name).toBe('betty-explorar');
    expect(skill?.label).toBe('Qué puedo hacer con Betty');
  });

  it('names the tools, the consent rule and the no-invention rule', () => {
    const content = skill?.content ?? '';

    expect(content).toContain('explore_betty');
    expect(content).toContain('search_use_cases');
    expect(content).toContain('install_template');
    expect(content).toContain('«sí» explícito');
    expect(content).toContain('Nunca inventes un caso');
    expect(content).toContain('Nunca vuelques el catálogo entero');
  });
});

describe('conectar-correo standard skill', () => {
  const { allFlatEntityMaps } =
    computeTwentyStandardApplicationAllFlatEntityMaps({
      now: '2026-01-01T00:00:00.000Z',
      workspaceId: WORKSPACE_ID,
      twentyStandardApplicationId: STANDARD_APPLICATION_ID,
    });

  const skill =
    allFlatEntityMaps.flatSkillMaps.byUniversalIdentifier[
      STANDARD_SKILL['conectar-correo'].universalIdentifier
    ];

  it('is present in the standard skill set, titled "Conectar tu correo"', () => {
    expect(skill?.name).toBe('conectar-correo');
    expect(skill?.label).toBe('Conectar tu correo');
  });

  it('covers app passwords, key without spaces and Hostinger', () => {
    expect(skill?.content).toContain('apppasswords');
    expect(skill?.content).toContain('sin espacios');
    expect(skill?.content).toContain('Hostinger');
  });
});
