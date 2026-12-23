import { AGENT_ROUTES } from './dag.mjs';

// An unsaved template. No provider writes, credentials, schedules or webhook publication.
export function teamWorkflow(provider = 'apple') {
  const instructions = [
    'Summarize the ticket priority and available evidence.',
    'Check the evidence and identify missing information.',
    'Verify the preceding claims against the ticket.',
    'Recommend a bounded recovery action. Do not execute it.',
    'Summarize the findings for human review.'
  ];
  const nodes = [
    { id:'start', type:'trigger' },
    { id:'ticket', type:'transform', label:'Ticket received' },
    ...Object.keys(AGENT_ROUTES).map((agentRole,i)=>({
      id:'agent'+i, type:'agent', label:agentRole, agentRole,
      task:instructions[i], provider, tool:'latest', memory:Math.min(i,2)
    })),
    { id:'approve', type:'approval' },
    { id:'result', type:'effect' }
  ].map((node,i)=>({...node, x:30+180*(Math.floor(i/3)%2 ? 2-i%3 : i%3), y:40+138*Math.floor(i/3)}));
  return { nodes, edges:nodes.slice(1).map((n,i)=>({id:'e'+i,from:nodes[i].id,to:n.id,when:'always'})) };
}
