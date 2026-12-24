// Most suites create team views as fixtures through GraphQL or REST, which take
// no contract. The view contract suites turn the enforcement on themselves.
// Imported before the app module, which reads the environment on import.
process.env.VIEW_CONTRACT_ENFORCED_IN_UI = 'false';
