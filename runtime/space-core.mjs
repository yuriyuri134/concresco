// Generated from DSH Super Agent (MIT) and Antumi (Apache-2.0). Types removed, module imports linked locally. See SPACE-AGENT-NOTICES.md.
import * as cryptoApi from 'node:crypto'
// 8c32a9d src/core/errors.ts
const errors=(()=>{
const USER_ERRORS = {
    unknownTicket: [
        'missing',
        'Unknown ticket'
    ],
    unknownProblem: [
        'missing',
        'Unavailable Eval not found'
    ],
    unknownTrigger: [
        'missing',
        'Unknown trigger'
    ],
    unknownAssignment: [
        'missing',
        'Unknown assignment'
    ],
    unknownBlock: [
        'missing',
        'Unknown settings block: {block}'
    ],
    unknownPromptRevision: [
        'missing',
        'Unknown prompt revision {revision}'
    ],
    unknownPromptPart: [
        'refused',
        'Unknown built-in prompt part {part}'
    ],
    ticketEnded: [
        'refused',
        'Ticket has ended'
    ],
    assignmentEnded: [
        'refused',
        'Assignment has ended; a newer assignment owns this ticket'
    ],
    evalFinished: [
        'refused',
        'Eval {eval} has finished or a later eval replaced it; decide the trigger\'s current eval'
    ],
    notAdmissible: [
        'refused',
        'Trigger is not admissible: {reason}'
    ],
    notExplicit: [
        'refused',
        'An accept through orchestrator_route is for explicit requests from allowed senders; assess proactive candidates with orchestrator_eval and orchestrator_eval_decide'
    ],
    ticketStopped: [
        'refused',
        'A person stopped this ticket; new work needs an accept through orchestrator_route'
    ],
    mandateRevoked: [
        'refused',
        'The current policy no longer holds this ticket\'s mandate; new work needs an accept through orchestrator_route'
    ],
    notRetryable: [
        'refused',
        'Only an open ticket can be retried, and only when its worker last reported failed or blocked and no person has sent a message since, or when delivering an Input to its worker failed'
    ],
    sourceThread: [
        'refused',
        'This is the thread the ticket started on; it stays subscribed'
    ],
    followedThread: [
        'refused',
        'This thread is the ticket\'s own, such as its pull request\'s; it stays subscribed'
    ],
    notFollowing: [
        'refused',
        'This ticket does not follow that thread'
    ],
    questionWithResult: [
        'refused',
        'A question for a person cannot also be a ready result or an answer; report it separately'
    ],
    askerWithoutQuestion: [
        'refused',
        'The message that raised a question needs the question it raised'
    ],
    notAsker: [
        'refused',
        'A question must name the person\'s message that raised it, which reached this ticket'
    ],
    notAnswerable: [
        'refused',
        'An answer must name the person\'s question it answers, which reached this ticket'
    ],
    ackEnded: [
        'refused',
        'Ticket ended; do not acknowledge historical requests'
    ],
    notReached: [
        'refused',
        'Trigger does not belong to this worker'
    ],
    handedBack: [
        'refused',
        'This ticket handed that trigger back already'
    ],
    handedBackHere: [
        'refused',
        'The worker of this ticket handed that trigger back as beyond it: accept it as new work, attach it to another ticket, or ignore it'
    ],
    workerDecides: [
        'refused',
        'This message reached ticket {tickets} on its thread: its worker decides whether it belongs there and hands back what does not, which then arrives as a candidate. Only a stop goes through orchestrator_route, with kind stop'
    ],
    ackNoChannel: [
        'refused',
        'Acknowledgement requires an assigned human source message'
    ],
    ackNotPerson: [
        'refused',
        'Use the original human trigger, not a bot, CI or worker report'
    ],
    notReady: [
        'refused',
        'Ticket is not ready for delivery. Keep progress internal and wait for a verified ready report; do not relabel progress as an answer or send it through another channel.'
    ],
    notAttention: [
        'refused',
        'Attention requires the ticket\'s current attention question in human_action. Routine unfinished work stays internal.'
    ],
    notQuestion: [
        'refused',
        'An answer must target the original human question, not a worker report or automated trigger'
    ],
    noAnswer: [
        'refused',
        'No worker answer is ready for this human trigger. Wait for the worker\'s report, or request one with orchestrator_ticket_request_status, which acts only on a worker that reported waiting; ordinary progress cannot be relabelled as an answer.'
    ],
    noChannel: [
        'refused',
        'No reply channel for this ticket or trigger'
    ],
    panelOnlyEnvironment: [
        'refused',
        'The execution environment (ticket directory, prepare command, blocked commands) can only be changed in the management panel'
    ],
    panelOnlyAccounts: [
        'refused',
        'Source fields that setup reads, such as account CLIs, can only be changed in the management panel'
    ],
    setupComplete: [
        'refused',
        'Setup is complete'
    ],
    modelUnavailable: [
        'refused',
        'The {block} model is not available: {error}'
    ],
    promptTooLong: [
        'refused',
        'Prompt configuration exceeds {limit} characters'
    ],
    promptPlaceholders: [
        'refused',
        'The “{part}” template must keep {placeholders}, which the system fills in'
    ],
    promptPartEmpty: [
        'refused',
        'The “{part}” part cannot be empty; reset it to follow its built-in text'
    ],
    sourceNotInstalled: [
        'refused',
        'The {source} Source kind is not installed'
    ],
    noLabels: [
        'refused',
        'This Source has no names to refresh'
    ],
    nothingToSync: [
        'refused',
        'The {source} Source\'s part of the Policy has nothing to sync from, or the Source is off or waiting for setup'
    ]
};
class UserError extends Error {
    code;
    values;
    missing;
    constructor(code, values = {}){
        const [kind, text] = USER_ERRORS[code];
        super(text.replace(/\{(\w+)\}/g, (match, name)=>values[name] ?? match)), this.code = code, this.values = values;
        this.missing = kind === 'missing';
    }
}

return {USER_ERRORS,UserError}
})();

// 8c32a9d src/core/model.ts
const model=(()=>{
const threadKey = (ref)=>`${ref.source}:${ref.id}`;
function isoTime(value) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toISOString() : value;
}
function followupOwners(trigger, records) {
    if (!trigger.human) return [];
    const disposition = records.triggers.disposition(trigger.id);
    if (!disposition || disposition.requeued) return [];
    const returned = new Set(disposition.handbacks?.map((item)=>item.ticketId));
    const reached = disposition.fanout.filter((id)=>!returned.has(id) && !disposition.context?.includes(id));
    if (!reached.length || records.threads.get(threadKey(trigger.threads[0]))?.evaluating?.triggerIds.includes(trigger.id)) return [];
    return reached.filter((id)=>{
        const ticket = records.tickets.get(id);
        return !!ticket && (liveTicket(ticket) || ticket.ended?.by !== 'human' && ticket.inputs.some((input)=>input.kind === 'trigger' && input.triggerId === trigger.id && ticket.undelivered.includes(input.id)));
    });
}
const settled = (decision)=>![
        'stop',
        'unavailable'
    ].includes(decision.kind) && !decision.reason.some((reason)=>[
            'stopNotExplicit',
            'stopUnknown',
            'routed'
        ].includes(reason.code));
const liveTicket = (ticket)=>!ticket.ended;
const ticketOutcome = (ticket)=>ticket.ended?.outcome;
const runningAssignment = (ticket)=>ticket.assignments.find((assignment)=>assignment.state === 'running');
function reached(ticket, trigger, thread, context = true) {
    if (ticket.origin.triggerId === trigger.id) return true;
    const input = ticket.inputs.some((item)=>item.kind === 'trigger' && item.triggerId === trigger.id);
    return trigger.threads.some((ref)=>{
        const current = thread(threadKey(ref));
        return current?.subscriptions.includes(ticket.id) === true && (context || !current.context?.includes(ticket.id));
    }) || input && (context || !trigger.threads.every((ref)=>thread(threadKey(ref))?.context?.includes(ticket.id)));
}
const latestAssignment = (ticket)=>ticket.assignments.at(-1);
const latestReport = (ticket)=>ticket.assignments.findLast((assignment)=>assignment.report)?.report;
function readUntil(ticket, progress = true) {
    const report = ticket.assignments.findLast((assignment)=>assignment.report && (progress || assignment.report.state !== 'progress'))?.report;
    return [
        report?.at ?? '',
        ...ticket.assignments.map((assignment)=>assignment.idleAt ?? '')
    ].reduce((a, b)=>a > b ? a : b);
}
function waitsForPerson(ticket) {
    const report = latestAssignment(ticket)?.report;
    if (report?.state !== 'blocked' && report?.state !== 'failed') return false;
    return !ticket.inputs.some((input)=>input.kind === 'trigger' && input.human && !input.context && input.at > report.at);
}

return {threadKey,isoTime,followupOwners,settled,liveTicket,ticketOutcome,runningAssignment,reached,latestAssignment,latestReport,readUntil,waitsForPerson}
})();

// 8c32a9d src/core/ids.ts
const ids=(()=>{
const { createHash }=cryptoApi;
function key(...values) {
    return createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 32);
}

return {key}
})();

// 8c32a9d src/core/part.ts
const part=(()=>{
const { UserError }=errors;
const { followupOwners, reached, threadKey }=model;
class EnginePart {
    options;
    repo;
    constructor(options){
        this.options = options;
        this.repo = options.repo;
    }
    now() {
        return this.options.now?.() ?? new Date().toISOString();
    }
    policy() {
        return this.options.policy();
    }
    owners(trigger) {
        return followupOwners(trigger, this.repo);
    }
    leftToWorkers(trigger) {
        const owners = this.owners(trigger);
        if (owners.length) throw new UserError('workerDecides', {
            tickets: owners.join(', ')
        });
    }
    handBack(ticketId, trigger, reason) {
        const decided = this.owners(trigger).includes(ticketId);
        const disposition = this.repo.triggers.disposition(trigger.id) ?? {
            fanout: [],
            at: this.now()
        };
        const handbacks = [
            ...disposition.handbacks ?? [],
            {
                ticketId,
                reason,
                at: this.now()
            }
        ];
        this.repo.triggers.saveDisposition(trigger.id, {
            ...disposition,
            handbacks
        });
        return decided && !this.owners(trigger).length && this.queueForEval(trigger);
    }
    takeUp(ticketId, triggerId) {
        const disposition = this.repo.triggers.disposition(triggerId);
        if (disposition && !disposition.acked?.includes(ticketId)) {
            this.repo.triggers.saveDisposition(triggerId, {
                ...disposition,
                acked: [
                    ...disposition.acked ?? [],
                    ticketId
                ]
            });
        }
    }
    queueForEval(trigger) {
        const primary = this.thread(trigger.threads[0]);
        if (primary.pending.includes(trigger.id) || primary.evaluating?.triggerIds.includes(trigger.id)) return false;
        primary.pending.push(trigger.id);
        this.repo.threads.save(primary);
        return true;
    }
    emit(type, data) {
        this.options.emit?.({
            type,
            at: this.now(),
            data
        });
    }
    require(ticketId) {
        const ticket = this.repo.tickets.get(ticketId);
        if (!ticket) throw new UserError('unknownTicket');
        return ticket;
    }
    thread(ref) {
        const k = threadKey(ref);
        return this.repo.threads.get(k) ?? {
            key: k,
            ref: {
                source: ref.source,
                id: ref.id
            },
            createdAt: this.now(),
            subscriptions: [],
            correlated: [],
            pending: [],
            meta: {}
        };
    }
    ticketsOnThread(thread) {
        return thread.subscriptions.flatMap((id)=>{
            const ticket = this.repo.tickets.get(id);
            return ticket ? [
                ticket
            ] : [];
        });
    }
    source(ticket) {
        return this.repo.triggers.get(ticket.origin.triggerId);
    }
    reaches(ticket, trigger, context = true) {
        return reached(ticket, trigger, (k)=>this.repo.threads.get(k), context);
    }
}

return {EnginePart}
})();

// 8c32a9d src/core/stage.ts
const stage=(()=>{
const { latestAssignment, waitsForPerson }=model;
function ticketStage(ticket) {
    if (ticket.ended) return {
        stage: 'ended'
    };
    if (ticket.delivery) return {
        stage: 'person',
        action: 'delivery'
    };
    if (ticket.attention) return {
        stage: 'person',
        action: 'answer'
    };
    const assignment = latestAssignment(ticket);
    const report = assignment?.report?.state;
    if (report === 'ready') return {
        stage: 'person',
        action: 'review'
    };
    if ((report === 'blocked' || report === 'failed') && waitsForPerson(ticket)) return {
        stage: 'person',
        action: report
    };
    if (!assignment || assignment.state === 'pending') return {
        stage: 'working',
        action: 'queued'
    };
    if (report === 'waiting' || assignment.state === 'ended') return {
        stage: 'idle'
    };
    return {
        stage: 'working'
    };
}
function canRetry(ticket) {
    return !ticket.ended && (waitsForPerson(ticket) || !!ticket.delivery);
}

return {ticketStage,canRetry}
})();

// 8c32a9d src/core/tickets.ts
const tickets=(()=>{
const { key }=ids;
const { UserError }=errors;
const { latestAssignment, latestReport, liveTicket, readUntil, runningAssignment, settled, threadKey, waitsForPerson }=model;
const { EnginePart }=part;
const { canRetry }=stage;
const sameChannel = (a, b)=>JSON.stringify(a) === JSON.stringify(b);
const automatic = (input)=>input?.kind === 'note' || input?.kind === 'trigger' && !input.human;
const readBefore = (input, until)=>input.readAt === undefined ? (input.deliveredAt && input.deliveredAt > input.at ? input.deliveredAt : input.at) <= until : !!input.readAt && input.readAt < until;
const STATUS_REQUEST = 'Report the current ticket status with orchestrator_report. This is a status-only request: do not resume implementation or perform external actions.';
class Tickets extends EnginePart {
    replies;
    constructor(options, replies){
        super(options), this.replies = replies;
    }
    create(id, decisionId, mandate, evaluation, outcome, at) {
        const { triggerIds } = evaluation;
        const primary = this.repo.triggers.get(evaluation.primary ?? triggerIds.at(-1));
        const origin = {
            triggerId: primary?.id ?? triggerIds[0],
            triggerIds
        };
        let ticket = {
            id,
            title: outcome.title,
            decisionId,
            mandate,
            channels: [],
            assignments: [],
            inputs: [],
            undelivered: [],
            createdAt: at,
            updatedAt: at,
            origin
        };
        for (const triggerId of triggerIds){
            const channel = this.repo.triggers.get(triggerId)?.channel;
            if (channel && !ticket.channels.some((item)=>sameChannel(item, channel))) ticket.channels.push(channel);
        }
        ticket = this.options.prepareTicket?.(ticket, outcome) ?? ticket;
        const assignment = this.newAssignment(ticket);
        this.repo.tickets.save(ticket);
        for (const triggerId of triggerIds)for (const ref of this.repo.triggers.get(triggerId)?.threads ?? [])this.subscribe(id, ref);
        if (outcome.acknowledgement && primary) this.replies.acknowledgeAccepted(id, primary, outcome.acknowledgement);
        this.options.executor.start(this.require(id), assignment);
        this.emit('ticket.created', {
            ticketId: id,
            decisionId,
            strength: mandate.strength
        });
    }
    bind(ticketId, thread, own) {
        if (!liveTicket(this.require(ticketId))) throw new UserError('ticketEnded');
        this.subscribe(ticketId, thread);
        const ticket = this.require(ticketId);
        const followed = threadKey(thread);
        const follow = ticket.follows?.find((item)=>item.thread === followed);
        if (follow) {
            follow.own ||= own;
            delete follow.closed;
        } else ticket.follows = [
            ...ticket.follows ?? [],
            {
                thread: followed,
                own
            }
        ];
        ticket.updatedAt = this.now();
        this.repo.tickets.save(ticket);
        return ticket;
    }
    threadClosed(thread, outcome, at) {
        const closed = threadKey(thread);
        for (const ticket of this.repo.tickets.open()){
            const follow = ticket.follows?.find((item)=>item.thread === closed && !item.closed);
            if (!follow) continue;
            follow.closed = {
                at,
                outcome
            };
            this.repo.tickets.save(ticket);
            const done = this.followsDone(ticket);
            if (!done || this.unfinished(ticket, at)) continue;
            const resumed = Date.parse(latestAssignment(ticket)?.createdAt ?? '') > Date.parse(at);
            this.end(ticket.id, 'executor', done.outcome, resumed ? this.now() : done.at);
        }
    }
    followsDone(ticket) {
        const follows = ticket.follows ?? [];
        const own = follows.filter((item)=>item.own);
        const counted = own.length ? own : follows;
        if (!counted.length || counted.some((item)=>!item.closed)) return undefined;
        return counted.map((item)=>item.closed).sort((a, b)=>a.at.localeCompare(b.at)).at(-1);
    }
    attachable(ticketId, triggerId) {
        const trigger = this.repo.triggers.get(triggerId);
        if (!trigger) throw new UserError('unknownTrigger');
        this.leftToWorkers(trigger);
        const current = this.require(ticketId);
        if (current.ended?.by === 'human') throw new UserError('ticketStopped');
        if (!liveTicket(current) && !this.policy().revalidate(current.mandate)) throw new UserError('mandateRevoked');
        return trigger;
    }
    attach(ticketId, trigger, note) {
        for (const ref of trigger.threads)this.subscribe(ticketId, ref);
        const current = this.repo.triggers.disposition(trigger.id) ?? {
            fanout: [],
            at: this.now()
        };
        const { context, requeued, ...disposition } = current;
        const followed = context?.filter((id)=>id !== ticketId);
        this.repo.triggers.saveDisposition(trigger.id, {
            ...disposition,
            fanout: [
                ...new Set([
                    ...disposition.fanout,
                    ticketId
                ])
            ],
            ...followed?.length ? {
                context: followed
            } : {}
        });
        const ticket = this.require(ticketId);
        const id = key('input', ticketId, 'trigger', trigger.id);
        const existing = ticket.inputs.find((input)=>input.id === id);
        const at = this.now();
        const input = (inputId)=>({
                id: inputId,
                kind: 'trigger',
                triggerId: trigger.id,
                at,
                ...note ? {
                    note
                } : {},
                ...trigger.human ? {
                    human: true
                } : {}
            });
        if (existing?.kind !== 'trigger') this.addInput(ticket, input(id));
        else if (note && ticket.undelivered.includes(id)) {
            existing.note = note;
            ticket.updatedAt = at;
            this.repo.tickets.save(ticket);
        } else if (requeued || !current.fanout.includes(ticketId) || context?.includes(ticketId) || !liveTicket(ticket)) {
            this.addInput(ticket, input(key('input', ticketId, 'trigger', trigger.id, 'attached', at)));
        } else if (note) this.addInput(ticket, input(key('input', ticketId, 'trigger', trigger.id, 'note', note)));
    }
    requestStatus(ticketId) {
        const ticket = this.require(ticketId);
        if (!liveTicket(ticket) || runningAssignment(ticket)?.report?.state !== 'waiting') return false;
        this.addInput(ticket, {
            id: `status:${ticketId}:${ticket.updatedAt}`,
            kind: 'text',
            text: STATUS_REQUEST,
            at: this.now()
        });
        return true;
    }
    stop(ticketId, reason) {
        this.end(ticketId, 'human', 'stopped', this.now(), reason);
        return this.require(ticketId);
    }
    retry(ticketId) {
        const ticket = this.require(ticketId);
        const latest = latestAssignment(ticket);
        if (!canRetry(ticket) || !latest) throw new UserError('notRetryable');
        this.endAssignment(ticket, latest, 'retried');
        this.requeueUntaken(ticket, latest);
        const assignment = this.newAssignment(ticket);
        ticket.updatedAt = this.now();
        this.repo.tickets.save(ticket);
        this.options.executor.stop(ticket, latest, 'retried');
        this.options.executor.start(ticket, assignment);
        return ticket;
    }
    markUnrelated(ticketId, thread, reason) {
        const ticket = this.require(ticketId);
        if (this.source(ticket)?.threads.some((ref)=>threadKey(ref) === thread)) throw new UserError('sourceThread');
        if (ticket.follows?.some((item)=>item.thread === thread)) throw new UserError('followedThread');
        if (!this.repo.threads.get(thread)?.subscriptions.includes(ticketId)) throw new UserError('notFollowing');
        this.dropSubscriptions(thread, 'executor', ticketId, reason);
        for (const trigger of this.triggersOf(ticket)){
            if (trigger.threads.some((ref)=>threadKey(ref) === thread) && this.owners(trigger).includes(ticketId)) this.handBack(ticketId, trigger, reason);
        }
    }
    policyChanged(from, to, effects) {
        const at = this.now();
        for (const ticket of this.repo.tickets.open().sort((a, b)=>a.createdAt.localeCompare(b.createdAt))){
            const effect = effects.get(ticket.id);
            if (effect) this.addInput(ticket, {
                id: key('input', ticket.id, 'policy', from, to, at),
                kind: 'policy-changed',
                from,
                to,
                at,
                effect
            });
        }
    }
    dropSubscriptions(thread, by, ticketId, reason) {
        const current = this.repo.threads.get(thread);
        const tickets = current?.subscriptions.filter((id)=>ticketId === undefined || id === ticketId) ?? [];
        if (!current || !tickets.length) return false;
        current.subscriptions = current.subscriptions.filter((id)=>!tickets.includes(id));
        this.repo.threads.save(current);
        for (const id of tickets){
            const ticket = this.repo.tickets.get(id);
            if (!ticket?.follows?.some((item)=>item.thread === thread)) continue;
            const { follows: before, ...rest } = ticket;
            const follows = before.filter((item)=>item.thread !== thread);
            this.repo.tickets.save(follows.length ? {
                ...rest,
                follows
            } : rest);
        }
        for (const id of tickets)this.emit('thread.unsubscribed', {
            threadKey: current.key,
            ticketId: id,
            by,
            ...reason ? {
                reason
            } : {}
        });
        return true;
    }
    addInput(ticket, input) {
        if (ticket.inputs.some((existing)=>existing.id === input.id)) return;
        ticket.inputs.push(input);
        ticket.updatedAt = this.now();
        const held = liveTicket(ticket) && automatic(input) && waitsForPerson(ticket);
        if (!held) ticket.undelivered.push(input.id);
        this.repo.tickets.save(ticket);
        if (!liveTicket(ticket) || held) return;
        const running = runningAssignment(ticket), latest = latestAssignment(ticket);
        if (running) this.options.executor.deliver(ticket, running);
        else if (latest?.state === 'pending' && !waitsForPerson(ticket)) this.options.executor.start(ticket, latest);
    }
    wake(ticketId) {
        const ticket = this.repo.tickets.get(ticketId);
        if (!ticket || liveTicket(ticket) || ticket.ended?.by === 'human' || !ticket.undelivered.length) return;
        const policy = this.policy();
        if (policy.paused) return;
        if (!policy.revalidate(ticket.mandate)) {
            this.refuse(ticket);
            return;
        }
        const first = ticket.undelivered.map((id)=>ticket.inputs.find((input)=>input.id === id)).find((input)=>input?.kind === 'trigger' && input.human);
        if (first?.kind !== 'trigger') return;
        const at = this.now();
        delete ticket.ended;
        ticket.updatedAt = at;
        const assignment = this.newAssignment(ticket);
        const resumed = {
            id: key('input', ticket.id, 'resumed', first.triggerId),
            kind: 'resumed',
            triggerId: first.triggerId,
            at
        };
        ticket.inputs.push(resumed);
        ticket.undelivered.unshift(resumed.id);
        this.repo.tickets.save(ticket);
        this.options.executor.start(ticket, assignment);
        this.emit('ticket.resumed', {
            ticketId,
            triggerId: first.triggerId
        });
    }
    triggersOf(ticket, ids) {
        return ticket.inputs.flatMap((input)=>input.kind === 'trigger' && (!ids || ids.includes(input.id)) ? this.repo.triggers.get(input.triggerId) ?? [] : []);
    }
    takenUp(ticket, trigger) {
        const acked = this.repo.triggers.disposition(trigger.id)?.acked;
        return acked ? acked.includes(ticket.id) : this.options.outbox.status(key('ack', trigger.id)) !== undefined;
    }
    untaken(ticket, ids) {
        return this.triggersOf(ticket, ids).filter((trigger)=>this.owners(trigger).includes(ticket.id) && !this.takenUp(ticket, trigger));
    }
    letGo(ticketId, waiting, left) {
        for (const trigger of [
            ...waiting,
            ...left
        ]){
            const disposition = this.repo.triggers.disposition(trigger.id);
            if (disposition?.fanout.includes(ticketId)) {
                this.repo.triggers.saveDisposition(trigger.id, {
                    ...disposition,
                    fanout: disposition.fanout.filter((id)=>id !== ticketId)
                });
            }
        }
        for (const trigger of left){
            const disposition = this.repo.triggers.disposition(trigger.id);
            const decision = disposition?.decisionId ? this.repo.decisions.get(disposition.decisionId) : undefined;
            const stopped = decision?.kind === 'stop' && decision.ticketId === ticketId && !disposition?.handbacks?.length;
            const decided = !!decision && (settled(decision) || stopped);
            if (!this.owners(trigger).length && !disposition?.acked?.length && !decided) this.queueForEval(trigger);
        }
    }
    refuse(ticket) {
        const waiting = this.triggersOf(ticket, ticket.undelivered), left = this.untaken(ticket, ticket.undelivered);
        ticket.undelivered = [];
        this.repo.tickets.save(ticket);
        this.letGo(ticket.id, waiting, left);
    }
    restart(ticket, running, reason, note) {
        this.endAssignment(ticket, running, reason);
        this.requeueUntaken(ticket, running);
        const assignment = this.newAssignment(ticket);
        const at = this.now();
        const input = {
            id: key('input', ticket.id, 'restart', assignment.id),
            kind: 'text',
            text: note,
            at
        };
        ticket.inputs.push(input);
        ticket.undelivered.push(input.id);
        ticket.updatedAt = at;
        this.repo.tickets.save(ticket);
        this.options.executor.start(ticket, assignment);
    }
    requeueUntaken(ticket, replaced) {
        const untaken = ticket.inputs.filter((input)=>input.kind === 'trigger' && input.readAt === null && input.deliveredTo === replaced.id && !ticket.undelivered.includes(input.id));
        ticket.undelivered.unshift(...untaken.map((input)=>input.id));
    }
    end(ticketId, by, outcome, at = this.now(), reason) {
        const ticket = this.require(ticketId);
        if (!liveTicket(ticket)) return;
        const stopping = ticket.assignments.filter((assignment)=>assignment.state !== 'ended');
        const why = reason && reason !== outcome ? {
            reason
        } : {};
        const until = readUntil(ticket);
        const waiting = this.triggersOf(ticket, ticket.undelivered);
        const left = this.untaken(ticket, ticket.inputs.flatMap((input)=>input.kind === 'trigger' && (!readBefore(input, until) || ticket.undelivered.includes(input.id)) ? [
                input.id
            ] : []));
        ticket.ended = {
            at,
            by,
            outcome,
            ...why
        };
        ticket.undelivered = [];
        ticket.updatedAt = this.now();
        delete ticket.attention;
        delete ticket.delivery;
        for (const assignment of stopping){
            assignment.state = 'ended';
            assignment.endedAt = at;
        }
        this.repo.tickets.save(ticket);
        this.letGo(ticketId, waiting, left);
        this.emit('ticket.ended', {
            ticketId,
            by,
            outcome,
            ...why
        });
        for (const assignment of stopping)this.options.executor.stop(ticket, assignment, reason ?? outcome);
    }
    unfinished(ticket, at) {
        const until = readUntil(ticket, false);
        const taken = this.triggersOf(ticket, ticket.inputs.flatMap((input)=>input.kind === 'trigger' && !readBefore(input, until) ? [
                input.id
            ] : [])).some((trigger)=>this.owners(trigger).includes(ticket.id) && this.takenUp(ticket, trigger));
        const latest = latestAssignment(ticket);
        if (taken || !(Date.parse(latest?.createdAt ?? '') > Date.parse(at))) return taken;
        const report = latest?.report;
        const later = ticket.inputs.some((input)=>input.kind !== 'policy-changed' && Date.parse(input.at) > Date.parse(report?.at ?? ''));
        return report?.state !== 'ready' || ticket.undelivered.length > 0 || later;
    }
    newAssignment(ticket) {
        const assignment = {
            id: key('assignment', ticket.id, String(ticket.assignments.length)),
            state: 'pending',
            createdAt: this.now()
        };
        ticket.assignments.push(assignment);
        delete ticket.delivery;
        return assignment;
    }
    endAssignment(ticket, assignment, reason) {
        assignment.state = 'ended';
        assignment.endedAt = this.now();
        assignment.endedReason = reason;
        this.emit('assignment.ended', {
            ticketId: ticket.id,
            assignmentId: assignment.id,
            reason
        });
    }
    note(ticketId, text) {
        const ticket = this.require(ticketId);
        if (!liveTicket(ticket)) throw new UserError('ticketEnded');
        const at = this.now();
        this.addInput(ticket, {
            id: key('input', ticketId, 'note', at, text),
            kind: 'note',
            text,
            at
        });
        return this.require(ticketId);
    }
    followForContext(ticketId, ref) {
        if (!liveTicket(this.require(ticketId))) throw new UserError('ticketEnded');
        if (this.thread(ref).subscriptions.includes(ticketId)) return false;
        this.subscribe(ticketId, ref);
        const thread = this.thread(ref);
        thread.context = [
            ...thread.context ?? [],
            ticketId
        ];
        this.repo.threads.save(thread);
        return true;
    }
    subscribe(ticketId, ref) {
        const thread = this.thread(ref);
        if (!thread.subscriptions.includes(ticketId)) {
            thread.subscriptions.push(ticketId);
            this.emit('thread.subscribed', {
                threadKey: thread.key,
                ticketId
            });
        }
        if (thread.context?.includes(ticketId)) thread.context = thread.context.filter((id)=>id !== ticketId);
        this.repo.threads.save(thread);
    }
}

return {automatic,Tickets}
})();

// 8c32a9d src/core/assignments.ts
const assignments=(()=>{
const { key }=ids;
const { UserError }=errors;
const { latestAssignment, liveTicket, runningAssignment }=model;
const { EnginePart }=part;
const { automatic }=tickets;
const RECOVERY_NOTE = 'The host restarted during this ticket. Inspect the current worktree, git history and GitHub state before continuing. Do not repeat an already completed external operation. Finish the original assignment and report its status.';
class Assignments extends EnginePart {
    tickets;
    replies;
    constructor(options, tickets, replies){
        super(options), this.tickets = tickets, this.replies = replies;
    }
    started(ticketId, assignmentId) {
        const ticket = this.require(ticketId);
        const assignment = ticket.assignments.find((item)=>item.id === assignmentId);
        if (!assignment || assignment.state === 'ended') return;
        assignment.state = 'running';
        assignment.startedAt ??= this.now();
        ticket.updatedAt = this.now();
        this.repo.tickets.save(ticket);
        if (liveTicket(ticket) && ticket.undelivered.length) this.options.executor.deliver(ticket, assignment);
        this.emit('assignment.started', {
            ticketId,
            assignmentId
        });
    }
    delivered(ticketId, assignmentId, inputIds) {
        const ticket = this.running(ticketId, assignmentId);
        if (!ticket) return;
        ticket.undelivered = ticket.undelivered.filter((id)=>!inputIds.includes(id));
        ticket.updatedAt = this.now();
        runningAssignment(ticket).deliveredAt = ticket.updatedAt;
        for (const input of ticket.inputs){
            if (input.kind === 'trigger' && inputIds.includes(input.id)) {
                input.readAt ??= null;
                input.deliveredTo = assignmentId;
            }
        }
        delete ticket.delivery;
        this.repo.tickets.save(ticket);
    }
    read(ticketId, inputIds) {
        const ticket = this.require(ticketId);
        if (!liveTicket(ticket)) return;
        for (const input of ticket.inputs)if (input.kind === 'trigger' && inputIds.includes(input.id)) input.readAt ||= this.now();
        this.repo.tickets.save(ticket);
    }
    turnEnded(ticketId, assignmentId) {
        const ticket = this.running(ticketId, assignmentId);
        if (!ticket) return;
        runningAssignment(ticket).idleAt = this.now();
        this.repo.tickets.save(ticket);
    }
    deliveryFailed(ticketId, assignmentId, error) {
        const ticket = this.running(ticketId, assignmentId);
        if (!ticket) return;
        ticket.delivery = {
            error: error.slice(0, 300),
            at: this.now()
        };
        this.repo.tickets.save(ticket);
    }
    interrupted(ticketId, assignmentId) {
        const ticket = this.running(ticketId, assignmentId);
        const running = ticket && runningAssignment(ticket);
        if (!ticket || !running) return;
        const report = running.report;
        const busy = !!running.deliveredAt && !!report && running.deliveredAt >= report.at;
        const settled = !!report && [
            'waiting',
            'ready',
            'blocked',
            'failed'
        ].includes(report.state) && !busy;
        if (!settled) this.tickets.restart(ticket, running, 'hostRestarted', RECOVERY_NOTE);
        else if (ticket.undelivered.length) this.options.executor.deliver(ticket, running);
    }
    report(ticketId, report) {
        const ticket = this.require(ticketId);
        if (!liveTicket(ticket)) throw new UserError('ticketEnded');
        if (report.question && (report.state === 'ready' || report.answers)) throw new UserError('questionWithResult');
        if (report.askedBy && !report.question) throw new UserError('askerWithoutQuestion');
        const person = (id, channel)=>{
            const trigger = this.repo.triggers.get(id);
            return !!trigger?.human && (!channel || !!trigger.channel) && this.reaches(ticket, trigger, false);
        };
        if (report.askedBy && !person(report.askedBy, true)) throw new UserError('notAsker');
        if (report.answers && !person(report.answers, false)) throw new UserError('notAnswerable');
        const assignment = runningAssignment(ticket) ?? latestAssignment(ticket);
        if (!assignment) throw new UserError('unknownAssignment');
        if (assignment.state === 'ended') throw new UserError('assignmentEnded');
        const at = this.now();
        const previous = ticket.attention;
        const ask = (question)=>({
                id: key('attention', ticketId, question, at),
                question,
                ...report.askedBy ? {
                    triggerId: report.askedBy
                } : {}
            });
        const asked = report.question && report.question !== previous?.question ? ask(report.question) : previous;
        const attention = report.question === null || report.state === 'ready' ? undefined : asked;
        if (attention) ticket.attention = attention;
        else delete ticket.attention;
        if (previous && previous.id !== attention?.id) this.replies.withdrawAttention(previous.id);
        assignment.report = {
            state: report.state,
            summary: report.summary,
            at
        };
        ticket.updatedAt = at;
        if (report.answers && !ticket.answers?.includes(report.answers)) ticket.answers = [
            ...ticket.answers ?? [],
            report.answers
        ];
        if (report.answers) this.takeUp(ticketId, report.answers);
        if (report.state === 'blocked' || report.state === 'failed') ticket.undelivered = ticket.undelivered.filter((id)=>!automatic(ticket.inputs.find((input)=>input.id === id)));
        this.repo.tickets.save(ticket);
        const ready = !ticket.follows?.length ? 'completed' : this.tickets.followsDone(ticket)?.outcome;
        const outcome = report.state === 'dropped' ? this.tickets.followsDone(ticket)?.outcome ?? 'dropped' : report.state === 'ready' ? ready : undefined;
        if (outcome) this.tickets.end(ticketId, 'executor', outcome, at);
        return this.require(ticketId);
    }
    running(ticketId, assignmentId) {
        const ticket = this.require(ticketId);
        return liveTicket(ticket) && runningAssignment(ticket)?.id === assignmentId ? ticket : undefined;
    }
}

return {Assignments}
})();

// 8c32a9d src/core/reasons.ts
const reasons=(()=>{
const REASONS = {
    said: '{text}',
    timeout: 'Assessment timed out',
    policyChanged: 'Policy changed during assessment',
    noAdmissible: 'No admissible trigger',
    startedTicket: 'Already started ticket {ticket}',
    acceptedBefore: 'Trigger {trigger} was accepted before',
    routed: 'Routed to ticket {ticket}',
    explicitRouted: 'Explicit request from an allowed sender routed by the orchestrator',
    humanStop: 'Human asked to stop',
    legacyImport: 'Imported from the pre-domain-model task record',
    forwarded: 'Forwarded to the worker of the Ticket already on this Thread',
    senderNotMember: 'The sender is not on the Source\'s list',
    retried: 'Retried by a person',
    hostRestarted: 'dsh-superagent restarted',
    stopUnknown: 'Stop target is unknown or already ended',
    stopNotExplicit: 'A stop needs an explicit request from a sender on the list',
    directionUnsettled: 'Implementation intent or target direction is not established, or a product/design decision is still required',
    noRuleMatched: 'No enabled admission rule matched',
    ignoredFromCard: 'Ignored from its card, without a rule assessment',
    observed: 'Observe mode: would accept ({text})'
};
const said = (text)=>({
        code: 'said',
        values: {
            text
        }
    });
function reasonText(reasons) {
    return [
        reasons ?? []
    ].flat().map((reason)=>{
        const template = REASONS[reason.code] ?? reason.code;
        const text = template.replace(/\{(\w+)\}/g, (match, name)=>reason.values?.[name] ?? match);
        return reason.triggerId ? `${reason.triggerId}: ${text}` : text;
    }).join('; ');
}

return {REASONS,said,reasonText}
})();

// 8c32a9d src/core/evals.ts
const evals=(()=>{
const { key }=ids;
const { UserError }=errors;
const { liveTicket, threadKey }=model;
const { said }=reasons;
const { EnginePart }=part;
const reasonOf = (reason)=>[
        typeof reason === 'string' ? said(reason) : reason
    ];
const stronger = (a, b)=>a === 'explicit' || b === 'explicit' ? 'explicit' : 'inferred';
const REQUEUES = 2;
class Evals extends EnginePart {
    tickets;
    constructor(options, tickets){
        super(options), this.tickets = tickets;
    }
    due(thread, policy) {
        const evaluation = thread.evaluating;
        if (!evaluation || policy.paused && evaluation.pausedAt) return;
        const now = this.now();
        if (policy.paused) evaluation.pausedAt = now;
        else if (evaluation.pausedAt) {
            evaluation.deadline = new Date(Date.parse(evaluation.deadline) + Date.parse(now) - Date.parse(evaluation.pausedAt)).toISOString();
            delete evaluation.pausedAt;
        } else if (evaluation.delivered && evaluation.deadline <= now) {
            this.expire(thread);
            return;
        } else return;
        this.repo.threads.save(thread);
    }
    delivered(evalId, policy) {
        const thread = this.repo.threads.active().find((item)=>item.evaluating?.id === evalId);
        if (!thread?.evaluating || thread.evaluating.delivered) return;
        const now = this.now();
        thread.evaluating.delivered = now;
        thread.evaluating.deadline = new Date(Date.parse(now) + policy.evalTimeoutMs).toISOString();
        this.repo.threads.save(thread);
    }
    expire(thread) {
        const expired = (thread.expired ?? 0) + 1;
        if (expired > REQUEUES) {
            this.finish(thread, thread.evaluating, {
                kind: 'unavailable',
                reason: [
                    {
                        code: 'timeout'
                    }
                ]
            });
            return;
        }
        const { id, triggerIds } = thread.evaluating;
        delete thread.evaluating;
        thread.expired = expired;
        thread.pending = [
            ...triggerIds,
            ...thread.pending.filter((item)=>!triggerIds.includes(item))
        ];
        this.repo.threads.save(thread);
        this.options.assessor.release?.(id);
    }
    start(threadKeyValue, policy) {
        const thread = this.repo.threads.get(threadKeyValue);
        const at = this.now();
        const delivered = (id)=>{
            const trigger = this.repo.triggers.get(id);
            return !!trigger && this.owners(trigger).length > 0;
        };
        if (thread.pending.some(delivered)) {
            const followups = thread.pending.filter(delivered);
            thread.pending = thread.pending.filter((id)=>!followups.includes(id));
            this.repo.threads.save(thread);
            for (const triggerId of followups)this.emit('trigger.followup', {
                triggerId
            });
            if (!thread.pending.length) return;
        }
        const accepted = this.accepted(thread.key);
        const started = thread.pending.filter((id)=>accepted.has(id));
        const startedTicket = (id)=>({
                code: 'startedTicket',
                triggerId: id,
                values: {
                    ticket: accepted.get(id).ticketId
                }
            });
        if (started.length) this.ignore(thread, started, started.map(startedTicket), policy, at);
        const triggers = thread.pending.flatMap((id)=>{
            const trigger = this.repo.triggers.get(id);
            return trigger ? [
                trigger
            ] : [];
        });
        const tickets = this.ticketsOnThread(thread);
        const reasons = [];
        let strongest;
        for (const trigger of triggers){
            const gate = policy.gate(trigger, thread, tickets);
            if (!gate.admissible) {
                reasons.push({
                    code: gate.reason,
                    triggerId: trigger.id
                });
                continue;
            }
            const later = gate.strength === strongest?.strength && trigger.at >= strongest.trigger.at;
            const weaker = !strongest || stronger(strongest.strength, gate.strength) !== strongest.strength;
            if (weaker || later) strongest = {
                trigger,
                strength: gate.strength,
                basis: gate.basis
            };
        }
        if (!strongest) {
            if (thread.pending.length) this.ignore(thread, [
                ...thread.pending
            ], reasons.length ? reasons : [
                {
                    code: 'noAdmissible'
                }
            ], policy, at);
            this.repo.threads.save(thread);
            return;
        }
        const evalId = key('eval', thread.key, policy.version, at, ...thread.pending);
        const deadline = new Date(Date.parse(at) + policy.evalTimeoutMs).toISOString();
        const { strength, trigger: { actor }, basis } = strongest;
        thread.evaluating = {
            id: evalId,
            threadKey: thread.key,
            triggerIds: thread.pending,
            primary: strongest.trigger.id,
            strength,
            actor,
            basis,
            policyVersion: policy.version,
            startedAt: at,
            deadline
        };
        thread.pending = [];
        this.repo.threads.save(thread);
        for (const trigger of triggers){
            this.repo.triggers.saveDisposition(trigger.id, {
                ...this.repo.triggers.disposition(trigger.id) ?? {
                    fanout: [],
                    at
                },
                evalId
            });
        }
        this.emit('eval.started', {
            evalId,
            threadKey: thread.key,
            triggerIds: thread.evaluating.triggerIds,
            strength: strongest.strength
        });
        this.options.assessor.request(this.candidateOf(thread));
    }
    candidate(triggerId) {
        const thread = this.holding(triggerId);
        return thread && this.candidateOf(thread);
    }
    decide(triggerId, outcome) {
        const trigger = this.repo.triggers.get(triggerId);
        if (!trigger) throw new UserError('unknownTrigger');
        const held = this.holding(triggerId);
        if (outcome.evalId && held?.evaluating?.id !== outcome.evalId) throw new UserError('evalFinished', {
            eval: outcome.evalId
        });
        const earlier = outcome.kind === 'accept' ? this.accepted(threadKey(trigger.threads[0])).get(triggerId) : undefined;
        if (earlier) {
            const others = held?.evaluating?.triggerIds.filter((id)=>id !== triggerId) ?? [];
            if (held && others.length) this.reassess(held, {
                code: 'acceptedBefore',
                values: {
                    trigger: triggerId
                }
            }, [
                triggerId
            ]);
            else if (held) {
                this.finish(held, held.evaluating, {
                    kind: 'ignore',
                    reason: [
                        {
                            code: 'startedTicket',
                            triggerId,
                            values: {
                                ticket: earlier.ticketId
                            }
                        }
                    ]
                });
            }
            return earlier;
        }
        if (outcome.kind !== 'stop') this.leftToWorkers(trigger);
        const thread = held ?? this.thread(trigger.threads[0]);
        const evaluation = held?.evaluating ?? this.directEval(thread, trigger, outcome.kind, outcome.kind === 'stop' ? outcome.ticketId : undefined);
        if (outcome.kind === 'accept' && evaluation.strength !== 'explicit' && !this.policy().admitsInferred(outcome.rules ?? [])) {
            throw new UserError('notExplicit');
        }
        return this.decideEval(thread, evaluation, outcome);
    }
    reevaluate(triggerId) {
        if (!this.requeue(triggerId)) return false;
        this.emit('trigger.requeued', {
            triggerId
        });
        return true;
    }
    requeue(triggerId) {
        const trigger = this.repo.triggers.get(triggerId);
        if (!trigger) throw new UserError('unknownTrigger');
        if (this.holding(triggerId)) return false;
        this.queueForEval(trigger);
        const disposition = this.repo.triggers.disposition(triggerId) ?? {
            fanout: [],
            at: this.now()
        };
        this.repo.triggers.saveDisposition(triggerId, {
            ...disposition,
            requeued: true
        });
        return true;
    }
    handback(ticketId, triggerId, reason) {
        const ticket = this.require(ticketId);
        if (!ticket.inputs.some((input)=>input.kind === 'trigger' && input.triggerId === triggerId)) throw new UserError('notReached');
        if (this.repo.triggers.disposition(triggerId)?.handbacks?.some((item)=>item.ticketId === ticketId)) throw new UserError('handedBack');
        return this.handBack(ticketId, this.repo.triggers.get(triggerId), reason);
    }
    dismiss(decisionId) {
        const decision = this.repo.decisions.get(decisionId);
        if (decision?.kind !== 'unavailable') throw new UserError('unknownProblem');
        decision.dismissed = true;
        this.repo.decisions.save(decision);
        return decision;
    }
    withdraw(trigger) {
        const thread = this.repo.threads.get(threadKey(trigger.threads[0]));
        if (!thread?.pending.includes(trigger.id)) return;
        thread.pending = thread.pending.filter((id)=>id !== trigger.id);
        this.repo.threads.save(thread);
    }
    routed(triggerId, ticketId) {
        const held = this.holding(triggerId);
        const reason = {
            code: 'routed',
            values: {
                ticket: ticketId
            }
        };
        if (held?.evaluating?.triggerIds.length === 1) this.finish(held, held.evaluating, {
            kind: 'ignore',
            reason: [
                reason
            ]
        });
        else if (held) this.reassess(held, {
            ...reason,
            triggerId
        }, [
            triggerId
        ]);
    }
    policyChanged(from, to) {
        for (const thread of this.repo.threads.active())if (thread.evaluating) this.reassess(thread, {
            code: 'policyChanged'
        });
        this.emit('policy.changed', {
            from,
            to
        });
    }
    reassess(thread, reason, without = []) {
        const ids = thread.evaluating.triggerIds.filter((id)=>!without.includes(id));
        const decision = this.finish(thread, thread.evaluating, {
            kind: 'unavailable',
            reason: [
                reason
            ]
        });
        const current = this.repo.threads.get(thread.key);
        current.pending = [
            ...ids,
            ...current.pending.filter((id)=>!ids.includes(id))
        ];
        this.repo.threads.save(current);
        return decision;
    }
    holding(triggerId) {
        const trigger = this.repo.triggers.get(triggerId);
        const thread = trigger && this.repo.threads.get(threadKey(trigger.threads[0]));
        return thread?.evaluating?.triggerIds.includes(triggerId) ? thread : undefined;
    }
    candidateOf(thread) {
        const evaluation = thread.evaluating;
        const triggers = evaluation.triggerIds.flatMap((id)=>{
            const trigger = this.repo.triggers.get(id);
            return trigger ? [
                trigger
            ] : [];
        });
        const { id: evalId, strength, policyVersion } = evaluation;
        return {
            evalId,
            thread,
            triggers,
            strength,
            policyVersion,
            tickets: this.ticketsOnThread(thread)
        };
    }
    ignore(thread, ids, reason, policy, at) {
        const evaluation = {
            id: key('eval', thread.key, 'ignored', policy.version, at, ...ids),
            threadKey: thread.key,
            triggerIds: ids,
            strength: 'inferred',
            actor: {
                source: thread.ref.source,
                id: ''
            },
            basis: {
                via: 'followup'
            },
            policyVersion: policy.version,
            startedAt: at,
            deadline: at
        };
        this.record(thread, evaluation, {
            kind: 'ignore',
            reason
        });
        thread.pending = thread.pending.filter((id)=>!ids.includes(id));
        delete thread.expired;
    }
    accepted(threadKey) {
        const accepted = new Map();
        for (const decision of this.repo.decisions.byThread(threadKey)){
            if (decision.kind !== 'accept' || !decision.ticketId) continue;
            for (const id of decision.triggerIds)if (!accepted.has(id)) accepted.set(id, decision);
        }
        return accepted;
    }
    directEval(thread, trigger, kind, ticketId) {
        const policy = this.policy();
        const gate = policy.gate(trigger, thread, this.ticketsOnThread(thread));
        if (!gate.admissible) throw new UserError('notAdmissible', {
            reason: gate.reason
        });
        const at = this.now();
        if (thread.pending.includes(trigger.id)) {
            thread.pending = thread.pending.filter((id)=>id !== trigger.id);
            this.repo.threads.save(thread);
        }
        const id = key('eval', thread.key, 'direct', trigger.id, kind, ...ticketId ? [
            ticketId
        ] : [], at);
        return {
            id,
            threadKey: thread.key,
            triggerIds: [
                trigger.id
            ],
            primary: trigger.id,
            strength: gate.strength,
            actor: trigger.actor,
            basis: gate.basis,
            policyVersion: policy.version,
            startedAt: at,
            deadline: at
        };
    }
    decideEval(thread, evaluation, outcome) {
        const audit = outcome.audit ? {
            audit: outcome.audit
        } : {};
        if (this.policy().version !== evaluation.policyVersion) {
            if (thread.evaluating?.id === evaluation.id) return this.reassess(thread, {
                code: 'policyChanged'
            });
            return this.finish(thread, evaluation, {
                kind: 'unavailable',
                reason: [
                    {
                        code: 'policyChanged'
                    }
                ],
                ...audit
            });
        }
        const unassessed = outcome.kind === 'ignore' && evaluation.strength !== 'explicit' && !outcome.audit ? [
            {
                code: 'ignoredFromCard'
            }
        ] : [];
        if (outcome.kind === 'ignore' || outcome.kind === 'unavailable') return this.finish(thread, evaluation, {
            kind: outcome.kind,
            reason: [
                ...unassessed,
                ...reasonOf(outcome.reason)
            ],
            ...audit
        });
        if (outcome.kind === 'stop') {
            const ticket = this.repo.tickets.get(outcome.ticketId);
            if (!ticket || !liveTicket(ticket)) return this.finish(thread, evaluation, {
                kind: 'ignore',
                reason: [
                    {
                        code: 'stopUnknown'
                    }
                ],
                ...audit
            });
            if (evaluation.strength !== 'explicit') return this.finish(thread, evaluation, {
                kind: 'ignore',
                reason: [
                    {
                        code: 'stopNotExplicit'
                    }
                ],
                ...audit
            });
            const decision = this.finish(thread, evaluation, {
                kind: 'stop',
                reason: reasonOf(outcome.reason),
                ticketId: ticket.id,
                ...audit
            });
            this.tickets.end(ticket.id, 'human', 'stopped', this.now(), typeof outcome.reason === 'string' ? outcome.reason : undefined);
            return decision;
        }
        return this.accept(thread, evaluation, outcome);
    }
    accept(thread, evaluation, outcome) {
        const at = this.now();
        const basis = {
            ...evaluation.basis,
            ...outcome.rules ? {
                rules: outcome.rules
            } : {}
        };
        const { strength, policyVersion, actor } = evaluation;
        const mandate = {
            strength,
            policyVersion,
            basis,
            actor,
            scope: outcome.scope
        };
        const ticketId = key('ticket', evaluation.id);
        const audit = outcome.audit ? {
            audit: outcome.audit
        } : {};
        const decision = this.finish(thread, evaluation, {
            kind: 'accept',
            reason: reasonOf(outcome.reason),
            ...audit,
            mandate,
            ticketId
        });
        this.tickets.create(ticketId, decision.id, mandate, evaluation, outcome, at);
        return decision;
    }
    finish(thread, evaluation, outcome) {
        const decision = this.record(thread, evaluation, outcome);
        if (thread.evaluating?.id !== evaluation.id) return decision;
        delete thread.evaluating;
        delete thread.expired;
        this.repo.threads.save(thread);
        this.options.assessor.release?.(evaluation.id);
        return decision;
    }
    record(thread, evaluation, outcome) {
        const at = this.now();
        const decision = {
            id: key('decision', evaluation.id),
            evalId: evaluation.id,
            threadKey: thread.key,
            triggerIds: evaluation.triggerIds,
            policyVersion: evaluation.policyVersion,
            at,
            kind: outcome.kind,
            reason: outcome.reason,
            strength: evaluation.strength,
            ...outcome.ticketId ? {
                ticketId: outcome.ticketId
            } : {},
            ...outcome.mandate ? {
                mandate: outcome.mandate
            } : {},
            ...outcome.audit ? {
                audit: outcome.audit
            } : {}
        };
        this.repo.decisions.save(decision);
        for (const id of evaluation.triggerIds){
            const disposition = this.repo.triggers.disposition(id) ?? {
                fanout: [],
                at
            };
            this.repo.triggers.saveDisposition(id, {
                ...disposition,
                evalId: evaluation.id,
                decisionId: decision.id
            });
        }
        this.emit('decision.recorded', {
            decisionId: decision.id,
            kind: decision.kind,
            threadKey: thread.key
        });
        return decision;
    }
}

return {Evals}
})();

// 8c32a9d src/core/intake.ts
const intake=(()=>{
const { key }=ids;
const { isoTime, liveTicket, threadKey }=model;
const { EnginePart }=part;
class Intake extends EnginePart {
    tickets;
    constructor(options, tickets){
        super(options), this.tickets = tickets;
    }
    receive(received) {
        const trigger = {
            ...received,
            at: isoTime(received.at)
        };
        if (!trigger.threads.length) throw new Error('A trigger must belong to at least one thread');
        if (this.repo.triggers.get(trigger.id)) return 'duplicate';
        const at = this.now();
        const filter = this.options.scope.scope(trigger);
        if (!filter.listened) {
            this.repo.triggers.save(trigger);
            this.repo.triggers.saveDisposition(trigger.id, {
                filtered: {
                    code: filter.reason
                },
                fanout: [],
                at
            });
            return 'filtered';
        }
        this.repo.triggers.save(trigger);
        const keys = trigger.threads.map(threadKey);
        const reached = new Map();
        for (const ref of trigger.threads){
            const thread = this.thread(ref);
            if (!thread.lastAt || trigger.at > thread.lastAt) thread.lastAt = trigger.at;
            thread.correlated = [
                ...new Set([
                    ...thread.correlated,
                    ...keys.filter((other)=>other !== thread.key)
                ])
            ];
            for (const ticketId of thread.subscriptions){
                const ticket = this.repo.tickets.get(ticketId);
                const followed = !!thread.context?.includes(ticketId);
                const resumes = trigger.human && ticket?.ended?.by !== 'human' && !followed;
                if (!ticket || !liveTicket(ticket) && !resumes) continue;
                reached.set(ticketId, {
                    ticket,
                    context: followed && (reached.get(ticketId)?.context ?? true)
                });
            }
            this.repo.threads.save(thread);
        }
        for (const [ticketId, { ticket, context: followed }] of reached){
            this.tickets.addInput(ticket, {
                id: key('input', ticketId, 'trigger', trigger.id),
                kind: 'trigger',
                triggerId: trigger.id,
                at,
                ...trigger.human ? {
                    human: true
                } : {},
                ...followed ? {
                    context: true
                } : {}
            });
        }
        const fanout = [
            ...reached.keys()
        ], context = fanout.filter((id)=>reached.get(id).context);
        const disposition = {
            fanout,
            ...context.length ? {
                context
            } : {},
            at
        };
        this.repo.triggers.saveDisposition(trigger.id, disposition);
        if (!this.owners(trigger).length) this.queueForEval(trigger);
        for (const ticketId of fanout)this.tickets.wake(ticketId);
        this.emit('trigger.received', {
            triggerId: trigger.id,
            threads: trigger.threads.map(threadKey)
        });
        return 'stored';
    }
}

return {Intake}
})();

// 8c32a9d src/core/replies.ts
const replies=(()=>{
const { key }=ids;
const { UserError }=errors;
const { latestAssignment, liveTicket, ticketOutcome }=model;
const { EnginePart }=part;
class Replies extends EnginePart {
    reply(request) {
        return request.purpose === 'acknowledgement' ? this.acknowledge(request) : this.answer(request);
    }
    acknowledgeAccepted(ticketId, trigger, text) {
        if (trigger.channel && trigger.human) this.options.outbox.send({
            id: key('ack', trigger.id),
            channel: trigger.channel,
            text,
            kind: 'acknowledgement',
            ticketId
        });
    }
    withdrawAttention(attentionId) {
        this.options.outbox.withdraw(key('attention-reply', attentionId));
    }
    acknowledge(request) {
        const ticket = this.require(request.ticketId);
        if (!liveTicket(ticket)) throw new UserError('ackEnded');
        const trigger = this.repo.triggers.get(request.triggerId);
        if (!trigger) throw new UserError('unknownTrigger');
        if (!this.reaches(ticket, trigger, false)) throw new UserError('notReached');
        if (!trigger.channel) throw new UserError('ackNoChannel');
        const id = key('ack', trigger.id);
        const existing = this.options.outbox.status(id);
        if (!existing && !trigger.human) throw new UserError('ackNotPerson');
        if (!existing) this.options.outbox.send({
            id,
            channel: trigger.channel,
            text: request.text,
            kind: 'acknowledgement',
            ticketId: ticket.id
        });
        this.takeUp(ticket.id, trigger.id);
        return {
            id,
            status: this.options.outbox.status(id) ?? 'pending',
            reused: existing !== undefined
        };
    }
    answer(request) {
        const trigger = request.triggerId ? this.repo.triggers.get(request.triggerId) : undefined;
        if (request.triggerId && !trigger) throw new UserError('unknownTrigger');
        const ticket = request.ticketId ? this.require(request.ticketId) : trigger ? this.repo.tickets.list().find((item)=>this.reaches(item, trigger)) : undefined;
        if (request.purpose === 'result') {
            const outcome = ticket && ticketOutcome(ticket);
            const reported = !!ticket && liveTicket(ticket) && latestAssignment(ticket)?.report?.state === 'ready';
            const ready = outcome === 'merged' || outcome === 'completed' || outcome === 'dropped' || reported;
            if (!ticket || !ready) throw new UserError('notReady');
        }
        const attention = request.purpose === 'attention' ? ticket?.attention : undefined;
        if (request.purpose === 'attention' && (!attention || attention.question !== request.question)) throw new UserError('notAttention');
        if (request.purpose === 'answer' && !trigger?.human) throw new UserError('notQuestion');
        const id = attention ? key('attention-reply', attention.id) : key('reply', trigger?.id ?? ticket?.id ?? '', request.text);
        const existing = this.options.outbox.status(id);
        const ready = !ticket || !trigger || ticket.answers?.includes(trigger.id);
        if (request.purpose === 'answer' && !ready && !existing) throw new UserError('noAnswer');
        const asker = attention?.triggerId ? this.repo.triggers.get(attention.triggerId) : undefined;
        const channel = request.purpose === 'answer' ? trigger.channel : asker?.channel ?? (ticket ? this.sourceChannel(ticket) : undefined);
        if (!channel) throw new UserError('noChannel');
        this.options.outbox.send({
            id,
            channel,
            text: request.text,
            kind: 'reply',
            ...ticket ? {
                ticketId: ticket.id
            } : {}
        });
        if (request.purpose === 'answer' && ticket && trigger && ticket.answers?.includes(trigger.id)) {
            ticket.answers = ticket.answers.filter((item)=>item !== trigger.id);
            this.repo.tickets.save(ticket);
        }
        return {
            id,
            status: this.options.outbox.status(id) ?? 'pending',
            reused: existing !== undefined
        };
    }
    sourceChannel(ticket) {
        return this.source(ticket)?.channel ?? ticket.channels[0];
    }
}

return {Replies}
})();

// 8c32a9d src/core/engine.ts
const engine=(()=>{
const { UserError }=errors;
const { isoTime, liveTicket }=model;
const { Assignments }=assignments;
const { Evals }=evals;
const { Intake }=intake;
const { Replies }=replies;
const { Tickets }=tickets;
class Engine {
    options;
    repo;
    replies;
    tickets;
    assignments;
    evals;
    intake;
    constructor(options){
        this.options = options;
        this.repo = options.repo;
        this.replies = new Replies(options);
        this.tickets = new Tickets(options, this.replies);
        this.assignments = new Assignments(options, this.tickets, this.replies);
        this.evals = new Evals(options, this.tickets);
        this.intake = new Intake(options, this.tickets);
    }
    receive(trigger) {
        return this.repo.atomic(()=>this.intake.receive(trigger));
    }
    bindThread(ticketId, thread, own) {
        return this.repo.atomic(()=>this.tickets.bind(ticketId, thread, own));
    }
    threadClosed(thread, outcome, at) {
        this.repo.atomic(()=>{
            this.tickets.threadClosed(thread, outcome, isoTime(at));
        });
    }
    evaluateDue() {
        const policy = this.options.policy();
        for (const thread of this.repo.threads.active())if (thread.evaluating) this.repo.atomic(()=>{
            this.evals.due(thread, policy);
        });
        if (policy.paused) return;
        for (const ticket of this.repo.tickets.active()){
            if (!liveTicket(ticket) && ticket.undelivered.length) this.repo.atomic(()=>{
                this.tickets.wake(ticket.id);
            });
        }
        for (const thread of this.repo.threads.active()){
            if (thread.pending.length && !thread.evaluating) this.repo.atomic(()=>{
                this.evals.start(thread.key, policy);
            });
        }
    }
    candidate(triggerId) {
        return this.evals.candidate(triggerId);
    }
    decide(triggerId, outcome) {
        return this.repo.atomic(()=>this.evals.decide(triggerId, outcome));
    }
    attach(ticketId, triggerId, note) {
        return this.repo.atomic(()=>{
            const handedBack = this.repo.triggers.disposition(triggerId)?.handbacks?.some((item)=>item.ticketId === ticketId);
            if (handedBack) throw new UserError('handedBackHere');
            const trigger = this.tickets.attachable(ticketId, triggerId);
            this.evals.withdraw(trigger);
            this.tickets.attach(ticketId, trigger, note);
            this.evals.routed(triggerId, ticketId);
            this.tickets.wake(ticketId);
            return this.repo.tickets.get(ticketId);
        });
    }
    requestStatus(ticketId) {
        return this.repo.atomic(()=>this.tickets.requestStatus(ticketId));
    }
    reply(request) {
        return this.repo.atomic(()=>this.replies.reply(request));
    }
    candidateDelivered(evalId) {
        this.repo.atomic(()=>{
            this.evals.delivered(evalId, this.options.policy());
        });
    }
    reevaluate(triggerId) {
        return this.repo.atomic(()=>this.evals.reevaluate(triggerId));
    }
    dismiss(decisionId) {
        return this.repo.atomic(()=>this.evals.dismiss(decisionId));
    }
    unsubscribe(thread) {
        return this.repo.atomic(()=>this.tickets.dropSubscriptions(thread, 'person'));
    }
    stopTicket(ticketId, reason) {
        return this.repo.atomic(()=>this.tickets.stop(ticketId, reason));
    }
    retryTicket(ticketId) {
        return this.repo.atomic(()=>this.tickets.retry(ticketId));
    }
    assignmentStarted(ticketId, assignmentId) {
        this.repo.atomic(()=>{
            this.assignments.started(ticketId, assignmentId);
        });
    }
    inputsDelivered(ticketId, assignmentId, inputIds) {
        this.repo.atomic(()=>{
            this.assignments.delivered(ticketId, assignmentId, inputIds);
        });
    }
    inputsRead(ticketId, inputIds) {
        this.repo.atomic(()=>{
            this.assignments.read(ticketId, inputIds);
        });
    }
    turnEnded(ticketId, assignmentId) {
        this.repo.atomic(()=>{
            this.assignments.turnEnded(ticketId, assignmentId);
        });
    }
    deliveryFailed(ticketId, assignmentId, error) {
        this.repo.atomic(()=>{
            this.assignments.deliveryFailed(ticketId, assignmentId, error);
        });
    }
    markUnrelated(ticketId, thread, reason) {
        this.repo.atomic(()=>{
            this.tickets.markUnrelated(ticketId, thread, reason);
        });
    }
    followForContext(ticketId, thread) {
        return this.repo.atomic(()=>this.tickets.followForContext(ticketId, thread));
    }
    note(ticketId, text) {
        return this.repo.atomic(()=>this.tickets.note(ticketId, text));
    }
    handback(ticketId, triggerId, reason) {
        return this.repo.atomic(()=>this.evals.handback(ticketId, triggerId, reason));
    }
    report(ticketId, report) {
        return this.repo.atomic(()=>this.assignments.report(ticketId, report));
    }
    assignmentInterrupted(ticketId, assignmentId) {
        this.repo.atomic(()=>{
            this.assignments.interrupted(ticketId, assignmentId);
        });
    }
    policyChanged(from, to, effects = new Map()) {
        this.repo.atomic(()=>{
            this.tickets.policyChanged(from, to, effects);
            this.evals.policyChanged(from, to);
        });
    }
}

return {Engine}
})();

// 8c32a9d src/core/memory.ts
const memory=(()=>{
const { latestAssignment }=model;
const clone = (value)=>structuredClone(value);
class MemoryRepositories {
    triggerRows = new Map();
    dispositions = new Map();
    threadRows = new Map();
    ticketRows = new Map();
    decisionRows = new Map();
    atomic(work) {
        const maps = [
            this.triggerRows,
            this.dispositions,
            this.threadRows,
            this.ticketRows,
            this.decisionRows
        ];
        const snapshot = maps.map((map)=>new Map(map));
        try {
            return work();
        } catch (error) {
            maps.forEach((map, index)=>{
                map.clear();
                for (const [id, value] of snapshot[index])map.set(id, value);
            });
            throw error;
        }
    }
    triggers = {
        get: (id)=>clone(this.triggerRows.get(id)),
        save: (trigger)=>{
            this.triggerRows.set(trigger.id, clone(trigger));
        },
        disposition: (id)=>clone(this.dispositions.get(id)),
        saveDisposition: (id, value)=>{
            this.dispositions.set(id, clone(value));
        }
    };
    threads = {
        get: (key)=>clone(this.threadRows.get(key)),
        save: (thread)=>{
            this.threadRows.set(thread.key, clone(thread));
        },
        list: ()=>[
                ...this.threadRows.values()
            ].map(clone),
        active: ()=>this.threads.list().filter((thread)=>thread.pending.length > 0 || thread.evaluating !== undefined)
    };
    tickets = {
        get: (id)=>clone(this.ticketRows.get(id)),
        save: (ticket)=>{
            this.ticketRows.set(ticket.id, clone(ticket));
        },
        list: ()=>[
                ...this.ticketRows.values()
            ].reverse().map(clone),
        open: ()=>this.tickets.list().filter((ticket)=>!ticket.ended),
        active: ()=>this.tickets.list().filter((ticket)=>ticket.undelivered.length > 0 || [
                    'pending',
                    'running'
                ].includes(latestAssignment(ticket)?.state ?? ''))
    };
    decisions = {
        get: (id)=>clone(this.decisionRows.get(id)),
        save: (decision)=>{
            this.decisionRows.set(decision.id, clone(decision));
        },
        byThread: (key)=>[
                ...this.decisionRows.values()
            ].filter((decision)=>decision.threadKey === key).map(clone)
    };
}

return {MemoryRepositories}
})();

// 010c40b packages/protocol/src/chat-quotes.ts
const chat_quotes=(()=>{
const MARKER = /^<!-- quote (\d+)(?: from (\S+))? -->$/;
function composeMessage(quotes, body) {
    const blocks = quotes.map((quote, index)=>{
        const marker = `<!-- quote ${index + 1}${quote.source && !quote.source.includes('-->') ? ` from ${quote.source}` : ''} -->`;
        const passage = quote.text.trim().split('\n').map((line)=>line.trim() ? `> ${line}` : '>').join('\n');
        const note = quote.note.replace(/\s*\n\s*/g, ' ').trim();
        return [
            marker,
            passage,
            ...note ? [
                '',
                note
            ] : []
        ].join('\n');
    });
    return [
        ...blocks,
        body.trim()
    ].filter(Boolean).join('\n\n\n');
}
function parseQuotes(message) {
    const lines = message.split('\n');
    const quotes = [];
    let at = 0;
    while(at < lines.length){
        const marker = MARKER.exec(lines[at]?.trim() ?? '');
        if (!marker) break;
        at++;
        const passage = [];
        while(at < lines.length && lines[at]?.startsWith('>')){
            passage.push((lines[at] ?? '').replace(/^> ?/, ''));
            at++;
        }
        let blank = 0;
        while(at < lines.length && lines[at]?.trim() === ''){
            blank++;
            at++;
        }
        let note = '';
        if (blank === 1 && at < lines.length && !MARKER.test(lines[at]?.trim() ?? '')) {
            note = lines[at]?.trim() ?? '';
            at++;
            while(at < lines.length && lines[at]?.trim() === '')at++;
        }
        quotes.push({
            source: marker[2] ?? null,
            text: passage.join('\n').trim(),
            note
        });
    }
    if (quotes.length === 0) return {
        quotes,
        body: message
    };
    return {
        quotes,
        body: lines.slice(at).join('\n').trim()
    };
}
function withoutQuoteMarkers(message) {
    return message.split('\n').filter((line)=>!MARKER.test(line.trim())).join('\n').trim();
}

return {composeMessage,parseQuotes,withoutQuoteMarkers}
})();

// 010c40b packages/protocol/src/tool-calls.ts
const tool_calls=(()=>{
function isCommandTool(name) {
    return name === 'Bash' || name === 'Monitor' || name === 'commandExecution';
}
function toolDisplayStatus(tool) {
    if (!isCommandTool(tool.name) || tool.status === 'running' || tool.status === 'denied' || tool.status === 'interrupted') return tool.status;
    if (tool.execution) return tool.execution.status === 'completed' ? 'done' : 'failed';
    return tool.status;
}
function commandExitCode(tool) {
    return isCommandTool(tool.name) ? tool.execution?.exitCode ?? null : null;
}
function toolRunStatus(tools) {
    const statuses = tools.map(toolDisplayStatus);
    const failed = statuses.filter((status)=>status === 'failed').length;
    const denied = statuses.filter((status)=>status === 'denied').length;
    const interrupted = statuses.filter((status)=>status === 'interrupted').length;
    const status = statuses.includes('running') ? 'running' : failed > 0 ? 'failed' : denied > 0 ? 'denied' : interrupted > 0 ? 'interrupted' : 'done';
    return {
        status,
        failed,
        denied,
        interrupted
    };
}
const SHELL_NOISE = new Set([
    'env',
    'exec',
    'nice',
    'nohup',
    'set',
    'sudo',
    'time'
]);
const SHELL_NOISE_WITH_ARG = new Set([
    '.',
    'cd',
    'source'
]);
const SHELL_RUNNERS = new Set([
    'bash',
    'bun',
    'bunx',
    'deno',
    'node',
    'npm',
    'npx',
    'pnpm',
    'python',
    'python3',
    'run',
    'sh',
    'ts-node',
    'tsx',
    'uv',
    'uvx',
    'yarn',
    'zsh'
]);
function commandKeyword(command) {
    const words = command.split(/[\s;&|()]+/).filter(Boolean);
    let skip = false;
    let runner = null;
    for (const word of words){
        if (skip) {
            skip = false;
            continue;
        }
        if (/^['"]/.test(word)) return runner ?? word.replace(/^['"]+|['"]+$/g, '');
        if (/^[A-Z_]\w*=/i.test(word)) continue;
        if (/^[+-]/.test(word)) continue;
        if (SHELL_NOISE_WITH_ARG.has(word)) {
            skip = true;
            continue;
        }
        if (SHELL_RUNNERS.has(word)) runner = word;
        if (SHELL_NOISE.has(word) || SHELL_RUNNERS.has(word)) continue;
        return /[\\/]/.test(word) ? word.split(/[\\/]/).pop() || word : word;
    }
    return words[0] ?? command;
}
function isSubagent(name) {
    return name === 'Task' || name === 'Agent' || name === 'spawnAgent';
}
function subagentBrief(input) {
    if (!input) return {
        kind: null,
        prompt: null
    };
    try {
        const parsed = JSON.parse(input);
        if (parsed && typeof parsed === 'object') {
            const kind = 'subagent_type' in parsed && typeof parsed.subagent_type === 'string' ? parsed.subagent_type : null;
            const prompt = 'prompt' in parsed && typeof parsed.prompt === 'string' ? parsed.prompt : null;
            return {
                kind,
                prompt
            };
        }
    } catch  {}
    return {
        kind: null,
        prompt: input
    };
}
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
function diffCounts(diffs) {
    let added = 0;
    let removed = 0;
    for (const diff of diffs){
        if (!diff.patch) continue;
        let oldLeft = 0;
        let newLeft = 0;
        let bareHunk = false;
        for (const line of diff.patch.split('\n')){
            const header = HUNK_HEADER.exec(line);
            if (header) {
                oldLeft = header[2] === undefined ? 1 : Number(header[2]);
                newLeft = header[4] === undefined ? 1 : Number(header[4]);
                bareHunk = false;
                continue;
            }
            if (line === '@@') {
                oldLeft = 0;
                newLeft = 0;
                bareHunk = true;
                continue;
            }
            if (oldLeft > 0 || newLeft > 0) {
                if (line.startsWith('+') && newLeft > 0) {
                    added++;
                    newLeft--;
                } else if (line.startsWith('-') && oldLeft > 0) {
                    removed++;
                    oldLeft--;
                } else if ((line.startsWith(' ') || line === '') && oldLeft > 0 && newLeft > 0) {
                    oldLeft--;
                    newLeft--;
                }
                continue;
            }
            if (bareHunk) {
                if (line.startsWith('+')) added++;
                else if (line.startsWith('-')) removed++;
                continue;
            }
            if (line.startsWith('+') && !line.startsWith('+++ ')) added++;
            else if (line.startsWith('-') && !line.startsWith('--- ')) removed++;
        }
    }
    return {
        added,
        removed
    };
}
const MCP_TOOL = /^mcp__(.+?)__(.+)$/;
function mcpToolParts(name, display) {
    if (display) return {
        server: display.server,
        name: display.name
    };
    const match = MCP_TOOL.exec(name);
    if (!match?.[1] || !match[2]) return null;
    return {
        server: match[1].replace(/^claude_ai_/, '').replace(/_/g, ' '),
        name: match[2]
    };
}
function formatTokens(count) {
    if (count < 1000) return String(count);
    if (count < 10_000) return `${(count / 1000).toFixed(1)}k`;
    if (count < 1_000_000) return `${Math.round(count / 1000)}k`;
    return `${(count / 1_000_000).toFixed(1)}M`;
}

return {isCommandTool,toolDisplayStatus,commandExitCode,toolRunStatus,commandKeyword,isSubagent,subagentBrief,diffCounts,mcpToolParts,formatTokens}
})();

export const {Engine}=engine, {MemoryRepositories}=memory, {composeMessage,parseQuotes}=chat_quotes, {toolRunStatus}=tool_calls
