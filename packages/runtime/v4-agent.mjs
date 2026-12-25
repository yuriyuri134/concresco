/**
 * Thin Space Agent v4 Adapter (M1)
 * 100% delegates to createV4Service() — identical truth projection & strict AI governance.
 */

const SPACE_AGENT_ACTOR = Object.freeze({ id: 'space-agent-v4', role: 'ai', scopes: ['read', 'propose'] });

export function createV4AgentAdapter(service) {
  return {
    actor: SPACE_AGENT_ACTOR,
    search: (args = {}) => service.search(args),
    getPresence: (presenceId, args = {}) => service.getPresence(presenceId, args),
    queryRows: (presenceId, versionId, args = {}) => service.queryRows(presenceId, versionId, args),
    getSurfacing: (args = {}) => service.getSurfacing(args),
    getImpact: (presenceId, args = {}) => service.getImpact(presenceId, args),
    getLineage: presenceId => service.getLineage(presenceId),
    evaluateLiveModel: args => service.evaluateLiveModel(args),
    evaluateMethodTemplate: args => service.evaluateMethodTemplate(args),
    compareCompetingMechanisms: args => service.compareCompetingMechanisms(args),
    propose: args => service.createProposal({ ...args, author: args.author || SPACE_AGENT_ACTOR.id }),
    decideProposal: (proposalId, args = {}) => service.decideProposal(proposalId, { ...args, actor: SPACE_AGENT_ACTOR }),
    readWorkingContext: contextId => service.getWorkingContext(contextId),
    inspectLiveSnapshot: ({ scopeId = null, focusPresenceId = null } = {}) => ({
      scopeId,
      focusPresenceId,
      surfacing: service.getSurfacing({ scopeId, focusPresenceId }),
      focus: focusPresenceId ? service.getPresence(focusPresenceId, { scopeId }) : null
    })
  };
}
