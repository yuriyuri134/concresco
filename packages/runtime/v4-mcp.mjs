/**
 * Thin MCP v4 Adapter (M1)
 * 100% delegates to createV4Service() — zero separate search/impact/surfacing logic.
 * Enforces actor.role='ai' so MCP callers can read/compute/propose, NEVER auto-adopt.
 */

const MCP_AI_ACTOR = Object.freeze({ id: 'mcp-v4-client', role: 'ai', scopes: ['read', 'propose'] });

export function createV4McpAdapter(service) {
  return {
    tools: [
      'v4_search',
      'v4_get_presence',
      'v4_query_rows',
      'v4_surfacing',
      'v4_impact',
      'v4_lineage',
      'v4_evaluate_model',
      'v4_evaluate_template',
      'v4_compare_mechanisms',
      'v4_propose',
      'v4_decide_proposal'
    ],
    async call(toolName, args = {}) {
      switch (toolName) {
        case 'v4_search':
          return service.search(args);
        case 'v4_get_presence':
          return service.getPresence(args.presenceId, args);
        case 'v4_query_rows':
          return service.queryRows(args.presenceId, args.versionId, args);
        case 'v4_surfacing':
          return service.getSurfacing(args);
        case 'v4_impact':
          return service.getImpact(args.presenceId, args);
        case 'v4_lineage':
          return service.getLineage(args.presenceId);
        case 'v4_evaluate_model':
          return service.evaluateLiveModel(args);
        case 'v4_evaluate_template':
          return service.evaluateMethodTemplate(args);
        case 'v4_compare_mechanisms':
          return service.compareCompetingMechanisms(args);
        case 'v4_propose':
          return service.createProposal({ ...args, author: args.author || MCP_AI_ACTOR.id });
        case 'v4_decide_proposal':
          // Explicitly passes AI actor so human-only adoption guard blocks with 403!
          return service.decideProposal(args.proposalId, { ...args, actor: MCP_AI_ACTOR });
        default:
          throw new Error(`UNKNOWN_V4_MCP_TOOL: ${toolName}`);
      }
    }
  };
}
