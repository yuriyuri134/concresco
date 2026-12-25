/**
 * Thin Space Agent v4 Adapter
 * 100% delegates to createV4Service() — sees the EXACT same WorkingContext, adoption
 * states, Correction-First queue, and 4-tier impact as Browser & MCP.
 */

export function createV4AgentAdapter(service) {
  return {
    search: (args = {}) => service.search(args),
    getPresence: (presenceId, args = {}) => service.getPresence(presenceId, args),
    getSurfacing: (args = {}) => service.getSurfacing(args),
    getImpact: (presenceId, args = {}) => service.getImpact(presenceId, args),
    getLineage: presenceId => service.getLineage(presenceId),
    readWorkingContext: contextId => service.getWorkingContext(contextId),
    inspectLiveSnapshot: ({ scopeId = null, focusPresenceId = null } = {}) => ({
      scopeId,
      focusPresenceId,
      surfacing: service.getSurfacing({ scopeId, focusPresenceId }),
      focus: focusPresenceId ? service.getPresence(focusPresenceId, { scopeId }) : null
    })
  };
}
