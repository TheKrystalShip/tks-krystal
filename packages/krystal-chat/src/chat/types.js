// The assistant chat's shapes, as JSDoc typedefs only. The module exports nothing at runtime; every
// other file in `src/chat`, `src/assistant` and `lib/assistantClient` names these through
// `import("./types.js").Name`, and the emitted declarations carry them to consumers.
//
// Three families live here:
//
//  - the wire contract's frames and bodies: a turn's frames and the event stream's are the harness's own,
//    field names exactly as `tks-assistant/docs/harness-protocol.md` writes them, and the rest as
//    `reference/assistant-wire-contract.md` states them (conversations, attachments, memory, commands, push);
//  - the transcript this chat holds: a conversation and its messages, built from frames by
//    `reduceTurnFrame` and from stored entries by `scaffoldHistory`;
//  - what a site passes in: the `profile`, the slots and the badge's words.

export {};

// ---------- the turn stream ----------

/**
 * @typedef {object} Usage What a turn's context window held when it ended. A figure the assistant did
 * not measure is absent.
 * @property {number} [contextWindow] tokens the window holds
 * @property {number} [usedTokens] tokens the conversation occupies in it
 * @property {{ amount: number, currency: string }} [cost] what the conversation cost so far, in an ISO 4217 currency; absent where the agent does not say
 */

/** @typedef {{ type: "turn.admitted", seq?: number, turnId: string, conversationId: string, queuedBehind?: string, ahead?: number, unattended?: boolean, source?: TurnSource }} TurnAdmittedFrame `unattended` marks a turn nobody started, such as a monitor's wake, which `source` names. It stays unattended until it ends. */
/**
 * What started a turn nobody started, or what a message the inbox holds comes from.
 * @typedef {object} TurnSource
 * @property {string} kind `monitor` for a monitor's wake, `work` for news of work the assistant follows, whose text quotes how each piece stands, `subagent` for the task a sub-agent's conversation was given by its parent, `subagent-report` for the reports sub-agents sent their parent, `shell` for the ends of commands left in the background; any other kind is drawn by its own name and `title`
 * @property {string} [id] the monitor's id; a sub-agent's task names its parent's conversation; empty on a source with `reports`, which name their own
 * @property {string} [title] its name as a person reads it, a monitor's description, or the followed works' names; a sub-agent's description; on a source with `reports`, their titles joined by commas
 * @property {boolean} [attended] on a sub-agent's task and report, whether a person follows the work
 * @property {string} [text] on a sub-agent's task, the prompt its parent gave it
 * @property {SourceReport[]} [reports] on `subagent-report` and `shell`, every report that started the turn, oldest first: a list for one as for many
 * @property {number} [times] on a monitor's wake that joins several occurrences, how many there were; the quote parts those it holds with an empty line
 * @property {number} [unread] how many of `times` are not in the quote: they were counted and the assistant did not read them
 */
/**
 * One report among those that started a turn: a sub-agent that went idle, or a command that ended.
 * @typedef {object} SourceReport
 * @property {string} id the sub-agent's conversation id, or the command's id
 * @property {string} title the sub-agent's description, or the command on one line
 * @property {"reported" | "partial" | "failed" | "stopped"} [state] how a sub-agent's run ended; `partial` when a limit ended it before the work was done; absent on a command, and where it is not known
 * @property {"steps" | "loop-guard"} [limit] on `partial`, which limit ended the run
 * @property {number} [steps] how many steps the run took
 * @property {string} [text] the sub-agent's whole last answer, or what it had written when it was cut off; how a command ended, with its output
 * @property {string} [reason] on `failed`, why
 * @property {string[]} [told] what the person wrote to the sub-agent since its last report, each message as they wrote it
 */
/** @typedef {{ type: "text.delta", seq?: number, text: string }} TextDeltaFrame */
/** @typedef {{ type: "text.reset", seq?: number, hook?: HookAnswer }} TextResetFrame */
/** @typedef {{ type: "audio.delta", seq?: number, mime: string, data: string }} AudioDeltaFrame */
/** @typedef {{ type: "thinking.delta", seq?: number, text: string }} ThinkingDeltaFrame */
/** @typedef {{ type: "context.compacting", seq?: number, stage: "clearing" | "summarizing" }} ContextCompactingFrame */
/** @typedef {{ type: "plan.updated", seq?: number, todos: TodoItem[] }} PlanUpdatedFrame The whole todo list of an agent that tells it beside its calls, in place of the one before; empty clears it. */
/** @typedef {{ type: "plan.page", seq?: number, planId: string, text?: string | null }} PlanPageFrame A plan written as a page of Markdown, in place of the one of that id; without text it goes. */
/** @typedef {{ type: "picture.shown", seq?: number, picture: AttachmentInfo }} PictureShownFrame A picture the agent put in its answer, after what it had written by then. */
/** @typedef {{ type: "form.asked", seq?: number, conversationId?: string, turnId?: string, request: FormRequest }} FormAskedFrame */
/** @typedef {{ type: "form.replied", seq?: number, conversationId?: string, turnId?: string, requestId: string, action: "opened" | "accept" | "decline" | "done" | "cancel", content?: Record<string, any> }} FormRepliedFrame `opened` is a page the person went to, `done` what they did there, and `cancel` a form withdrawn. */
/** @typedef {{ type: "shell.updated", seq?: number, conversationId: string, commands: ShellCommand[] }} ShellUpdatedEvent */
/** @typedef {{ type: "conversation.settings", seq?: number, conversationId: string, settings: AgentSetting[] }} ConversationSettingsEvent */
/** @typedef {{ type: "agent.word", seq?: number, conversationId: string, severity: "info" | "warning" | "error", title: string, description?: string | null }} AgentWordEvent */

/**
 * What an agent asks of the person in the middle of its work: fields to fill in, or a page to open.
 * @typedef {object} FormRequest
 * @property {string} requestId
 * @property {string} message what it is for
 * @property {FormField[]} [fields] in the order they are shown
 * @property {string} [url] a page to open, in place of fields
 */

/**
 * @typedef {object} FormField
 * @property {string} name what its value is sent under
 * @property {"text" | "number" | "one" | "several" | "yesno" | "day" | "moment"} kind
 * @property {string} label
 * @property {string} [description]
 * @property {boolean} [optional] it may stay empty
 * @property {string | number | boolean | string[]} [value] what the agent suggests
 * @property {{ value: string, label: string, description?: string }[]} [options] of `one` and `several`
 * @property {number} [min] of a number its value, of words their length, of `several` how many
 * @property {number} [max]
 * @property {boolean} [whole] a number without a fraction
 * @property {"email" | "uri"} [format] of words
 */

/** @typedef {{ action: "accept" | "decline", content?: Record<string, string | number | boolean | string[]> }} FormAnswer */

/**
 * A plan written as a page.
 * @typedef {object} PlanPage
 * @property {string} planId
 * @property {string} text Markdown
 */

/**
 * A command an agent runs in a conversation.
 * @typedef {object} ShellCommand
 * @property {string} id
 * @property {string} command as the agent wrote it
 * @property {string} [turnId]
 * @property {string} [callId] the call that started it
 * @property {boolean} [background] it goes on after its call was answered
 * @property {string} [startedAt] absent when it is not known, on one that began before the page did
 * @property {string} [endedAt] absent while it runs
 * @property {"exited" | "stopped" | "stopped-by-person" | "timed-out" | "too-much-output"} [end]
 * @property {number} [exitCode]
 * @property {boolean} [stoppable] false on one the agent does not stop alone
 */

/** @typedef {{ text: string, skipped?: number, next: number, running: boolean }} ShellOutput What a command printed from a point on; `skipped` lines before `text` are left out, and `next` is where the next part begins. */

/**
 * What the chat may do with a conversation's commands.
 * @typedef {object} ShellHandle
 * @property {ShellCommand[]} commands as they now stand, with those that ended while this page watched
 * @property {(command: ShellCommand, after: number) => Promise<ShellOutput>} output
 * @property {(command: ShellCommand) => Promise<unknown>} [onStop] ends one alone; absent where none may be stopped
 */

/**
 * A setting an agent names for a conversation.
 * @typedef {object} AgentSetting
 * @property {string} id
 * @property {string} name
 * @property {string} [description]
 * @property {string} [category] `mode` (how the agent works, which stands on the composer), `model`, `thought_level`, or the agent's own
 * @property {"select" | "boolean"} type
 * @property {string | boolean} value
 * @property {{ value: string, name: string, description?: string, group?: string }[]} [options] of a `select`
 */

/** @typedef {{ id: string, name: string, description?: string, command?: string }} SignInMethod `command` is what the person runs in a terminal, for a way that is only there. */
/** @typedef {{ name: string, methods: SignInMethod[], page?: { url: string, open: () => void } }} SignInAsk `page` is what the way under way asks the person to open; `open` says it was. */

/** @typedef {{ type: "step.ended", seq?: number, usage: Usage }} StepEndedFrame */
/** @typedef {{ type: "tool.started", seq?: number, callId: string | number, tool: string, arguments?: any, title?: string, class?: string, label?: string, printed?: boolean }} ToolStartedFrame One that names a call still running says it again, as it now stands. `printed` marks a call whose result is what a command printed. */
/** @typedef {{ type: "tool.progress", seq?: number, callId?: string | number, tool?: string, text: string, key?: string }} ToolProgressFrame */
/** @typedef {{ type: "tool.success" | "tool.failed", seq?: number, callId: string | number, tool: string, text: string, outcome?: string, card?: any, durationMs?: number, refused?: boolean, allowedHere?: boolean, hook?: HookAnswer }} ToolResultFrame `hook` is what stopped a call that never ran; `allowedHere` marks a call the conversation's own rules let run without asking. */
/** @typedef {{ handle: string, kind?: "proposal" | "change" | "edit", edits?: ChangeEdit[], verb: string, subject: string, target: string, summary: string, expiresAt: string, conversationId?: string }} Confirmation A change a tool made, as the harness describes it. */
/** @typedef {{ type: "tool.confirmation", seq?: number, callId?: string | number, tool?: string, confirmation: Confirmation }} ToolConfirmationFrame */
/** @typedef {{ type: "question", seq?: number, callId?: string | number, questions: Question[] }} QuestionFrame */
/** @typedef {{ type: "permission.asked", seq?: number, request: PermissionRequest, conversationId?: string, turnId?: string, notifyAfter?: string }} PermissionAskedFrame `notifyAfter` is when the person's notification of the ask is held until, for quiet hours; absent when it is sent now. */
/** @typedef {{ type: "permission.replied", seq?: number, requestId: string, callId?: string, reply: "once" | "always" | "reject", message?: string, conversationId?: string, turnId?: string, source?: string, repliedAt?: string }} PermissionRepliedFrame `source` names the surface that answered as a person reads it ("Cinema", "a notification"); absent on an answer that carries none. */
/** @typedef {{ type: "image.queued", seq?: number, imageId: string, conversationId: string, place: number }} ImageQueuedFrame */
/** @typedef {{ type: "image.progress", seq?: number, imageId: string, conversationId: string, step: number, of: number }} ImageProgressFrame */
/** @typedef {{ type: "image.ready", seq?: number, imageId: string, conversationId: string, image: ImageInfo }} ImageReadyFrame */
/** @typedef {{ type: "image.failed", seq?: number, imageId: string, conversationId: string, reason: string, message: string }} ImageFailedFrame */
/** @typedef {{ type: "image.kept" | "image.discarded", seq?: number, imageId: string, conversationId: string }} ImageDecidedFrame */
/** @typedef {ImageQueuedFrame | ImageProgressFrame | ImageReadyFrame | ImageFailedFrame} ImageCourseFrame */
/** @typedef {{ type: "log.gap", seq?: number, firstSeq: number }} LogGapFrame */
/** @typedef {{ type: "turn.error", seq?: number, code: "assistant_failed" | "cancelled" | "interrupted", message: string, hook?: HookBreak }} TurnErrorFrame */
/** @typedef {{ type: "turn.final", seq?: number, text: string, usage?: Usage, recordId?: number, outcome?: "ok" | "capHit" | "empty", past?: PastTurn[] }} TurnFinalFrame `outcome` is `capHit` when the loop guard or the step limit ended the turn; `past` holds the turns of other conversations the answer drew on, best first. */

/**
 * A product's own proposal frame (a drafted blueprint, a file change), read beside the harness's
 * `tool.confirmation`. `subject` is `{ id, resource? }` here and a string on the harness's frame.
 * @typedef {object} CommandProposedFrame
 * @property {"command.proposed"} type
 * @property {string} verb
 * @property {{ id: string, resource?: string }} [subject]
 * @property {string} [instanceName]
 * @property {string} [confirm] the sentence the action is offered with
 * @property {string} [reason]
 * @property {FileChange} [file]
 * @property {string} [token] the handle that redeems the action
 * @property {string} [configValue] a draft's starting content
 */

/** @typedef {{ type: "input.held", seq?: number, inputId: string, delivery: "steer" | "queue", conversationId: string, turnId: string }} InputHeldFrame The only frame of a message the conversation's inbox holds: for the running turn `turnId`, or a turn of its own after it. */
/** @typedef {{ type: "input.delivered", seq?: number, inputId: string, text: string, messageId?: string }} InputDeliveredFrame A message the person steered into the running turn reached it, before its next model call. */
/** @typedef {{ inputId: string, delivery: "steer" | "queue", text: string, messageId: string, attachments: number, createdAt: string, source?: TurnSource }} PendingInput A message a conversation's inbox holds, not yet delivered; `source` names a wake that waits as one. */
/** @typedef {{ kind: "working" | "asks" | "form" | "waiting" | "new" | "bad" | "done" | "partial", words: string }} ConversationStatus What a conversation is doing, as a list of them says it; `partial` is a sub-agent a limit ended before its work was done. */
/** @typedef {{ type: "inbox.updated", conversationId: string, inputs: PendingInput[] }} InboxUpdatedEvent What a conversation's inbox holds changed; it carries the whole inbox. */
/** @typedef {{ text: string, messageId?: string, inputId?: string, replyAt?: number }} SteerNote A message the person steered into a turn, drawn as theirs within the answer it reached; `replyAt` is how much of the reply stood before it, when it reached the turn as the reply was written. */
/** @typedef {{ type: "turn.gated", seq?: number, gate: "todo", open: string[] }} TurnGatedFrame A stop gate sent the reply back and the turn goes on; `open` is the todo items still open. */
/** @typedef {{ type: "turn.resumed", seq?: number, after: number }} TurnResumedFrame The turn picks up where a restart of the assistant left it. */
/** @typedef {{ type: "memory.used", seq?: number, entries: MemoryUse[] }} MemoryUsedFrame The saved entries the harness put beside the person's message, best match first, sent once before the answer. */
/** @typedef {{ type: "past.found", seq?: number, turns: PastTurn[] }} PastFoundFrame The turns of the person's other conversations the harness put beside their message, best first, sent once before the answer. */
/** @typedef {{ gate: "todo", open: string[], after: number }} GateNote A stop gate that sent an answer's reply back, after `after` of its calls. */
/** @typedef {{ title: string, after: number }} RewriteNote An answer a check took back and had written again, after `after` of its calls. */
/** @typedef {{ after: number }} ResumeNote The answer picking up after a restart of the assistant, after `after` of its calls. */

/**
 * Every frame a turn stream delivers to `onEvent`.
 * @typedef {TurnAdmittedFrame | TextDeltaFrame | TextResetFrame | AudioDeltaFrame | ThinkingDeltaFrame | ContextCompactingFrame
 *   | StepEndedFrame | PlanUpdatedFrame | PlanPageFrame | PictureShownFrame | FormAskedFrame | FormRepliedFrame | ToolStartedFrame | ToolProgressFrame | ToolResultFrame | ToolConfirmationFrame | QuestionFrame
 *   | PermissionAskedFrame | PermissionRepliedFrame | LogGapFrame
 *   | ImageQueuedFrame | ImageProgressFrame | ImageReadyFrame | ImageFailedFrame | ImageDecidedFrame
 *   | TurnErrorFrame | TurnFinalFrame | CommandProposedFrame | MemoryUsedFrame | PastFoundFrame
 *   | InputHeldFrame | InputDeliveredFrame | TurnGatedFrame | TurnResumedFrame} Frame
 */

/**
 * One question the assistant put to the person: two to six options, the recommended one first.
 * @typedef {object} Question
 * @property {string} question
 * @property {string} [header]
 * @property {{ label: string, description?: string }[]} options
 * @property {boolean} multiple
 * @property {boolean} custom whether the person may answer in their own words
 */

/**
 * The person's answer to one question; `labels` exactly as sent, in the order shown.
 * @typedef {object} Answer
 * @property {string} [header]
 * @property {string} question
 * @property {string[]} labels
 * @property {string} [text]
 */

/**
 * The body of `POST /turn`.
 * @typedef {object} TurnRequest
 * @property {string} [prompt] required unless `answers`, `attachments`, `resume` or `continue` is given
 * @property {Answer[]} [answers]
 * @property {string[]} [attachments] ids of the caller's uploads, in order
 * @property {string} [conversationId] at most 200 characters and no `/`; absent is `default`
 * @property {string} [messageId] makes the request idempotent; the client mints one when absent
 * @property {"voice"} [style] a reply about to be read aloud
 * @property {boolean} [speak]
 * @property {"wav" | "pcm"} [speechFormat]
 * @property {"steer" | "queue"} [delivery] how the message reaches a conversation a turn runs on: into that turn before its next step (the default), or as a turn of its own after it
 * @property {boolean} [resume] goes on with the conversation's unfinished turn; carries no `prompt`, `answers` or `attachments`
 * @property {boolean} [continue] starts a turn with no prompt that picks up the conversation's last turn, when it was cut off; carries no `prompt`, `answers` or `attachments`
 * @property {number} [rewindThrough] takes the conversation back before the turn is admitted: the record id of the last turn it keeps, or `0` to keep none; a cut that names no shown turn is refused with `400` and the code `rewind-unknown`; a rewind is not combined with `resume`, `continue` or an inbox message
 */

// ---------- the event stream ----------

/** @typedef {{ type: "hello" }} HelloFrame The client's own report that the stream opened. */
/** @typedef {{ type: "turn.started", seq?: number, turnId: string, conversationId: string, prompt?: string, startedBy?: string | null, startedAt?: string | null, queuedBehind?: string | null, unattended?: boolean, source?: TurnSource }} EventTurnStarted `unattended` marks a turn nobody started and `source` what started it; absent reads as a turn a person started. */
/** @typedef {{ type: "monitors.updated", seq?: number, conversationId: string, monitors: MonitorInfo[] }} EventMonitors A conversation's monitors changed, looked, fired or ended; it carries the conversation's whole list, ended ones included. */
/**
 * A quiet line the transcript draws for what happened without waking the model.
 * @typedef {object} QuietNote
 * @property {string} key
 * @property {number} at epoch ms, where it stands among the turns
 * @property {number} [time] epoch ms the line shows, when its words do not say it
 * @property {string} icon
 * @property {"success"} [tone]
 * @property {boolean} [alert]
 * @property {string} text
 * @property {{ label: string, onClick: () => void }} [action] one press the line offers, after its words
 */
/**
 * A poll's last call of its tool.
 * @typedef {object} MonitorCheck
 * @property {string} at
 * @property {string} saw the first line of what the tool answered, or of why the call failed
 * @property {boolean} [failed] the call failed; the monitor goes on
 */
/**
 * What came of one moment of a monitor.
 * @typedef {object} MonitorRun
 * @property {string} at
 * @property {"woke" | "expired" | "failed" | "stopped"} outcome
 * @property {string} [detail]
 */
/**
 * A monitor of a conversation, which wakes it when what it watches happens (wire contract, "Monitors").
 * @typedef {object} MonitorInfo
 * @property {string} id
 * @property {string} conversationId
 * @property {string} description its name, as the assistant wrote it
 * @property {string} prompt what the assistant meant to do once it happened
 * @property {"clock" | "poll" | "event" | "work"} source a time, a read tool's result, an event of the agent's server, or work a tool began, which the assistant follows unasked
 * @property {string} watches what it watches, in the assistant's words
 * @property {string} [target] the read tool or the event type; absent for a time and for followed work
 * @property {Record<string, string>} [arguments] the tool's or the event's argument values, as text
 * @property {string} [until] the text it waits for; absent when any change wakes it
 * @property {"match" | "no-match" | "change"} [on] for a poll, what wakes it
 * @property {string} [when] for a time, when it comes, in words
 * @property {boolean} once it ends on its first wake
 * @property {string} [endsAt] when it ends on its own if nothing happens
 * @property {string} [nextAt] when it next looks or comes due
 * @property {string} createdAt
 * @property {string} [endedAt]
 * @property {string} [endedBecause] `woke`, `expired`, `over` (followed work ended), `stopped by the person`, `stopped by the assistant` or `stopped by the server`
 * @property {number} checks how many times a poll called its tool
 * @property {MonitorCheck} [lastCheck]
 * @property {MonitorRun[]} runs its latest wakes, ends and failed reads, oldest first
 * @property {boolean} [stoppable] false on one that is not stopped alone
 */
/**
 * What the chat may do with the monitors its answers drew: read a monitor as it stands now, and stop it.
 * @typedef {object} MonitorHandle
 * @property {(monitor: MonitorInfo) => MonitorInfo} current the monitor as the conversation's list now holds it
 * @property {(monitor: MonitorInfo) => Promise<unknown>} [onStop] stops it; absent where nothing may be stopped
 */
/**
 * One tool an agent's model may be offered, and the operators' switch of it.
 * @typedef {object} ToolSwitchInfo
 * @property {string} name
 * @property {string} description
 * @property {"assistant" | "agent"} group the assistant's own tools, or the agent's
 * @property {boolean} on whether the model is offered it
 * @property {boolean} switchable false for the tools the assistant itself stands on
 * @property {string} [by] the subject of the operator who switched it last; absent at the host's default
 * @property {string} [at] when it was switched last
 * @property {number} [standing] for a tool that makes standing work, how much of it stands, everyone's
 */
/**
 * What a hook answered in a turn, on the frame of what it stopped and in the history.
 * @typedef {object} HookAnswer
 * @property {string} hook
 * @property {string} title the hook as a person reads it
 * @property {"before-call" | "after-call" | "before-end"} point
 * @property {"held" | "refused" | "noted" | "continued" | "taken-back" | "amended" | "broke"} answer
 * @property {string} [tool]
 * @property {string} [callId]
 * @property {number} [after] at the turn's end, how many of its calls had answered
 * @property {string} [at]
 */
/**
 * A hook that broke and stopped a turn.
 * @typedef {object} HookBreak
 * @property {string} hook
 * @property {string} title
 * @property {string} point
 * @property {string} [tool] the tool of the call it was asked about
 * @property {string} [reason] what went wrong, in the operators' list alone
 * @property {string} [at]
 */
/**
 * One of the agent's hooks, as its operators manage it.
 * @typedef {object} HookInfo
 * @property {string} name
 * @property {string} title
 * @property {string} description what it does; empty on one an operator wrote
 * @property {"assistant" | "operator"} source the assistant's own check, or one an operator wrote
 * @property {string} point
 * @property {boolean} on
 * @property {string} [by] the subject of the operator who switched or wrote it last
 * @property {string} [at]
 * @property {string} [tool] on one an operator added, the tool whose calls it is for; absent at the turn's end
 * @property {string} [script]
 * @property {HookBreak} [broken] how it broke last, while it has not run since
 */
/** @typedef {{ name: string, description?: string, parameters?: any }} HookTool A tool a hook may be for, with the JSON Schema of its arguments as the assistant is given it. */
/** @typedef {{ hooks: HookInfo[], scripts: boolean, tools: HookTool[], starts: { point: string, script: string }[] }} HookList `scripts` says whether hooks may be added on the assistant's host, and `starts` what a new script begins as at each point. */
/** @typedef {{ title: string, point: string, tool?: string, script: string }} HookWrite */
/** @typedef {{ hook: HookWrite, arguments?: string, text?: string }} HookTry A hook asked about a call or an answer that never happened. */
/** @typedef {{ outcome: "passed" | "spoke" | "broke", said?: string, reason?: string, durationMs?: number }} HookTried `said` is what the script said against it. */
/**
 * What the chat reads of a sub-agent (wire contract §4.2): a child conversation of the same agent. `prompt` and
 * `parentTitle` are on the sub-agent's own history only; `asked` is on the card of a follow-up call only.
 * @typedef {object} SubagentInfo
 * @property {string} id the sub-agent's conversation id
 * @property {string} parentId the conversation that started it
 * @property {string} [parentTitle]
 * @property {string} description a short label of the task
 * @property {string} [prompt] the task as the assistant wrote it
 * @property {"working" | "waiting" | "reported" | "partial" | "failed" | "stopped"} state `partial` when a limit ended its run before the work was done
 * @property {number} [step] the step its run is on, while it works or waits
 * @property {number} [maxSteps] the most steps a run may take
 * @property {boolean} [followUp] it works again after a report or a stop
 * @property {string} [turnId] the turn of its running call, which Stop ends and an ask is answered in
 * @property {PermissionRequest} [ask] what a call of its run asks the person, while it waits
 * @property {string} [reason] why it failed
 * @property {"steps" | "loop-guard"} [limit] on `partial`, which limit ended its run
 * @property {number} [steps] on `partial`, how many steps the run took
 * @property {string} createdAt
 * @property {string} [reportedAt] when it last went idle and reported its answer, or the part of it that it had
 * @property {string} [stoppedAt]
 * @property {boolean} [parentTold] the parent was told of the stop: the person stopped it alone
 * @property {boolean} [unattended]
 * @property {string} [asked] on the card of a follow-up call, what the assistant asked it again
 */
/** @typedef {{ type: "subagents.updated", seq?: number, conversationId: string, subagents: SubagentInfo[] }} EventSubagents A conversation's sub-agents as they now stand, after one started, took a step, asked, was answered, went idle or was stopped; `conversationId` is the parent. */
/**
 * A `subagent` call as its row keeps it.
 * @typedef {object} SubagentCall
 * @property {string} prompt what the assistant asked
 * @property {string} description the label the assistant gave the task
 * @property {boolean} again the call is a follow-up to a sub-agent it started
 * @property {SubagentInfo} [card] the sub-agent as it stood when the call returned
 */
/**
 * What the chat may do with the sub-agents in a conversation: read each as it stands now, open its conversation, stop
 * it, and answer an ask it waits on.
 * @typedef {object} SubagentHandle
 * @property {(sub: SubagentInfo) => SubagentInfo} current the sub-agent as the conversation's list now holds it
 * @property {(sub: SubagentInfo) => string | null} [waitsFor] whom the report of a sub-agent that is done waits for: the one that still works by its description, or how many others; null when it waits for none
 * @property {SubagentInfo[]} asking the sub-agents that wait on the person, with the ask each waits on
 * @property {string} [parentTitle] on a sub-agent's own conversation, the title of the conversation that started it
 * @property {(sub: SubagentInfo) => void} [onOpen] opens its conversation
 * @property {(sub: SubagentInfo) => Promise<unknown>} [onStop] ends its run; its parent is told
 * @property {(msg: Message, reply: "once" | "always" | "reject", message?: string) => unknown} [onReply] answers the ask it waits on, on the ask's own route
 */
/** @typedef {{ type: "turn.ended", seq?: number, turnId: string, conversationId?: string, outcome?: "ok" | "error" | "cancelled" | "interrupted", silent?: boolean, notifyAfter?: string }} EventTurnEnded `silent` marks an unattended turn that replied `[SILENT]`; `notifyAfter` is when its notification is held until, for the person's quiet hours. */
/** @typedef {{ type: "conversation.started" | "conversation.updated" | "conversation.deleted", seq?: number, conversationId: string, change?: "turn" | "compacted" | "feedback" | "reviewed" | "rewound", branchedFrom?: BranchedFrom }} EventConversation */
/** @typedef {{ type: "commands.updated" }} EventCommands What `commands()` answers changed. */
/** @typedef {{ type: "conversation.switches", seq?: number, conversationId: string, think: boolean }} EventSwitches */
/** @typedef {{ type: "conversation.rules", seq?: number, conversationId: string, rules: ConversationRule[] }} EventRules A conversation's own rules changed on some surface; it carries the whole list. */
/**
 * One of a conversation's own rules: a permission the product asks about by default, allowed in this conversation or
 * not. `permission` is `*` with an empty `title` for every ask in the conversation.
 * @typedef {object} ConversationRule
 * @property {string} permission
 * @property {string} title what the rule lets happen, as a person reads it
 * @property {boolean} allowed
 * @property {string} [changedAt] when it was last allowed or taken back
 */
/** @typedef {{ type: "confirmation.pending", seq?: number, conversationId: string, confirmation: Confirmation }} EventConfirmationPending */
/** @typedef {{ type: "confirmation.running", seq?: number, conversationId: string, handle: string }} EventConfirmationRunning */
/** @typedef {{ type: "confirmation.resolved", seq?: number, conversationId: string, handle: string, resolution: Resolution }} EventConfirmationResolved */

/**
 * Every frame `GET /events` delivers, plus the turn frames of an assistant whose stream carries one
 * conversation's turn.
 * @typedef {(HelloFrame | EventCommands | EventTurnStarted | EventTurnEnded | EventConversation | EventSwitches | EventRules | FormAskedFrame | FormRepliedFrame | ShellUpdatedEvent | ConversationSettingsEvent | AgentWordEvent | EventMonitors | EventSubagents | EventConfirmationPending
 *   | EventConfirmationRunning | EventConfirmationResolved | LogGapFrame | Frame)} EventFrame
 */

// ---------- conversations on the wire ----------

/**
 * A row of `GET /conversations`. `title` is never null: the first prompt on one line, or `New chat`.
 * @typedef {object} ConversationInfo
 * @property {string} id
 * @property {string} title
 * @property {string} createdAt
 * @property {string} lastActivityAt
 * @property {number} turnCount
 * @property {boolean} think
 * @property {BranchedFrom} [branchedFrom] the conversation this one is a branch of; absent on a conversation that is not a branch
 * @property {SubagentInfo} [subagent] what this conversation is as a sub-agent, without its `prompt`; absent on a conversation that is not one
 * @property {number} [subagentsWorking] the sub-agents of this conversation that work or wait on the person
 * @property {boolean} [subagentAsking] one of them has an ask waiting
 */

/**
 * Where a branch parted from the conversation it came from. `conversationId` and `title` are empty
 * when that conversation is deleted.
 * @typedef {object} BranchedFrom
 * @property {string} conversationId
 * @property {string} title
 * @property {boolean} [deleted]
 * @property {number} [throughRecordId] the record id of the last turn the branch keeps; absent when it keeps nothing
 */

/**
 * A branch of a conversation, as the original lists it.
 * @typedef {object} BranchTo
 * @property {string} conversationId
 * @property {string} title
 * @property {number} [throughRecordId] the record id of the last turn the branch keeps; absent when it keeps nothing
 */

/**
 * A stored tool call inside a turn record.
 * @typedef {object} StoredToolCall
 * @property {string} tool
 * @property {string | number} [callId] the call's id, as its frames carried it
 * @property {boolean} [printed] its result is what a command printed
 * @property {string} [title] the call as a person reads it, filled from its arguments
 * @property {string} [class] the tool's class: read, search, fetch, write or reversible
 * @property {string} [label]
 * @property {string} [summary]
 * @property {string} [outcome] the tool's one line on what came of the call
 * @property {number} [durationMs]
 * @property {any} [card]
 * @property {any} [result]
 * @property {any} [arguments]
 * @property {boolean} [isError]
 * @property {boolean} [refused] the call was refused and never ran
 * @property {StoredConfirmation} [confirmation]
 * @property {StoredPermission} [permission] what the call asked the person, and how they answered
 * @property {HookAnswer} [hook] the hook that stopped the call, which never ran
 * @property {Resolution} [resolution]
 * @property {Question[]} [questions] what a tool of the agent's server put to the person, drawn as questions beside the turn
 */

/**
 * An ask a running call put to the person (`permission.asked`), as frames and stored calls carry it.
 * @typedef {object} PermissionRequest
 * @property {string} requestId
 * @property {string} callId
 * @property {string} tool
 * @property {string} permission
 * @property {string[]} patterns what the call acts on
 * @property {string[]} always the patterns an Always allow saves; empty for an ask that is put every time, which has no Always allow
 * @property {string} title the action as a person reads it
 * @property {string} [summary]
 * @property {ChangeEdit[]} [edits] what the call would edit
 * @property {boolean} [notification] whether a push notification's buttons may answer it
 * @property {boolean} [reasked] put again because what the person was shown changed since they answered
 * @property {string} [rule] on a command that asks every time whatever was allowed, the rule it met: `push`, `download`, `source`, `delete`, `disk`, `publish` or `unclear`; `summary` is then the command
 */

/**
 * How an ask ended, as a stored call keeps it.
 * @typedef {object} StoredPermission
 * @property {PermissionRequest} request
 * @property {"once" | "always" | "reject" | "here"} reply `here` when the conversation's own rules let the call run and nobody was asked
 * @property {string} [message] what the person wrote with a rejection
 * @property {string} [source] the surface that answered, named as a person reads it: a site's name, "a notification"; absent on an answer recorded without one
 * @property {string} [repliedAt] when it was answered
 */

/**
 * The rules a person's turns run under, and what their Always allow saved.
 * @typedef {object} PermissionList
 * @property {{ permission: string, pattern: string, action: "allow" | "ask" | "deny", title?: string }[]} rules
 * @property {{ id: string, permission: string, pattern: string, title: string, createdAt: string }[]} approvals
 * @property {AlwaysAsk[]} [always] the commands that ask every time, on an assistant that runs commands
 */

/**
 * A kind of command that asks every time, whatever was allowed.
 * @typedef {object} AlwaysAsk
 * @property {string} rule
 * @property {string} title what such a command does, as a person reads it
 * @property {string} [folder] the project whose commands the person may let go of it, on the one rule that can be; absent on the others
 * @property {boolean} asks false where the person let it go for `folder`
 */

/**
 * A proposal a stored tool left waiting on the person.
 * @typedef {object} StoredConfirmation
 * @property {string} handle
 * @property {string} [conversationId] the conversation that holds it, when that is not the one that restates it
 * @property {string} verb
 * @property {string} [subject]
 * @property {string} [target]
 * @property {string} [summary]
 * @property {string} [expiresAt]
 * @property {"proposal" | "change" | "edit"} [kind] absent reads as `proposal`; a `change` is made already, an `edit` is applied by Keep
 * @property {ChangeEdit[]} [edits] what a change or an edit edits
 * @property {Resolution} [resolution]
 */

/**
 * What a change edited: the whole text before and after, or the changed region of a long file, whose
 * first line is `startLine` (1 when absent) in both.
 * @typedef {object} ChangeEdit
 * @property {string} path names what was edited: a file relative to its owner, or the product's own name for the thing
 * @property {string} before
 * @property {string} after
 * @property {number} [startLine]
 */

/**
 * Where a change or an edit stands: undecided, a decision being carried out, kept, undone, or failed
 * (the decision ran and did not work).
 * @typedef {"undecided" | "deciding" | "kept" | "undone" | "failed"} ChangeStanding
 */

/**
 * How a proposal, a change or an edit ended. A proposal ends confirmed, declined, expired or failed; a
 * change or an edit kept, undone or failed.
 * @typedef {object} Resolution
 * @property {"confirmed" | "declined" | "expired" | "failed" | "kept" | "undone"} status
 * @property {string} [result] the outcome in words
 * @property {number | string} [at]
 */

/**
 * The turn inside a history entry.
 * @typedef {object} TurnRecord
 * @property {string} prompt
 * @property {string} [final] the reply
 * @property {string} [thinking]
 * @property {AttachmentInfo[]} [attachments]
 * @property {StoredToolCall[]} [tools]
 * @property {TodoItem[]} [todos] the todo list an agent told beside its calls, as the turn left it
 * @property {PlanPage} [plan] the plan the agent wrote as a page
 * @property {(AttachmentInfo & { replyAt?: number })[]} [shown] the pictures the agent put in its answer
 * @property {(FormRequest & { state: string, content?: Record<string, any>, repliedAt?: number })[]} [forms] what the agent asked the person to fill in or to open, and how each ended
 * @property {Usage} [usage]
 * @property {"ok" | "error" | "capHit" | "cancelled" | "empty" | "interrupted" | "unfinished"} [outcome]
 * @property {{ text: string, messageId?: string, at?: string, after?: number, replyAt?: number }[]} [steers] the messages the person steered into the turn while it ran, in the order they reached it
 * @property {{ gate: "todo", open?: string[], after?: number, at?: string }[]} [gates] the times a stop gate sent the reply back
 * @property {{ after?: number, at?: string }[]} [resumes] the times the turn picked up after a restart of the assistant
 * @property {HookAnswer[]} [hooks] what the agent's hooks answered during the turn
 * @property {MemoryUse[]} [memories] the saved entries the harness put beside the message
 * @property {PastTurn[]} [pastFound] the turns of the person's other conversations the harness put beside the message
 * @property {PastTurn[]} [past] the turns of the person's other conversations the reply drew on, best first
 * @property {boolean} [unattended] a turn nobody started, such as a monitor's wake
 * @property {boolean} [silent] an unattended turn that replied `[SILENT]`: it had nothing to tell the person
 * @property {number} [continues] the record id of the turn a continuation carries on from; the continuation's own prompt is empty
 * @property {TurnSource} [source] what started a turn nobody started
 */

/**
 * One entry of a conversation's history: a turn, a checkpoint, or a notice the harness tells the person.
 * @typedef {object} HistoryEntry
 * @property {"turn" | "checkpoint" | "notice" | "review" | "rule"} [kind]
 * @property {{ severity: "info" | "warning" | "error", title: string, description?: string | null }} [word] what the agent said beside its answers, on a notice of its own
 * @property {{ permission: string, title?: string, allowed: boolean }} [rule] the rule the person allowed or took back, on a rule; `createdAt` is when
 * @property {string} [notice] the line told, on a notice
 * @property {{ remembered: ReviewedLine[], forgotten: ReviewedLine[] }} [review] what a memory review of the conversation wrote, on a review
 * @property {TurnRecord} [turn]
 * @property {string} [startedAt]
 * @property {string} [createdAt]
 * @property {number} [recordId] the id feedback names
 * @property {number} [turnId]
 * @property {string} [conversationId] the conversation that holds the record, on an entry a branch inherits from its original; absent on the conversation's own entries
 * @property {{ rating?: "up" | "down", note?: string | null }} [feedback]
 * @property {boolean} [edited] the first turn after the conversation was rewound, when the message sent differs from the one it replaced: its message is drawn as Edited
 */

/**
 * `GET /conversations/{id}`: the history oldest first, and the proposals still waiting.
 * @typedef {object} ConversationDetail
 * @property {string} id
 * @property {boolean} think
 * @property {HistoryEntry[]} entries
 * @property {CommandProposedFrame[]} [pending]
 * @property {BranchedFrom} [branchedFrom] the conversation this one is a branch of
 * @property {BranchTo[]} [branches] this conversation's own branches that are not deleted, oldest first
 * @property {SubagentInfo} [subagent] on a sub-agent's own conversation, what it is, with its `prompt` and its parent's title
 * @property {SubagentInfo[]} [subagents] this conversation's sub-agents, oldest first
 */

/**
 * A turn of the caller's that has not ended, as `GET /turns` lists it.
 * @typedef {object} OpenTurn
 * @property {string} turnId
 * @property {string} conversationId
 * @property {string} [prompt]
 * @property {string | null} [startedBy]
 * @property {string | null} [startedAt]
 * @property {"running" | "queued"} state
 * @property {string | null} [queuedBehind]
 * @property {boolean} [unattended] a turn nobody started, as its `turn.started` said
 * @property {TurnSource} [source] what started it
 */

/**
 * `POST /conversations/{id}/compact`.
 * @typedef {{ compacted: boolean, messagesCompacted?: number, summary?: string }} CompactResult
 */

/**
 * The body of `POST /conversations/{id}/turns/{recordId}/feedback`.
 * @typedef {{ rating?: "up" | "down" | null, note?: string | null }} FeedbackBody
 */

// ---------- attachments ----------

/**
 * What an upload became, and what a stored message lists. `localUrl` is this page's copy of what it
 * sent and is never stored.
 * @typedef {object} AttachmentInfo
 * @property {string} [id]
 * @property {"image" | "text" | "document"} kind
 * @property {string} name
 * @property {string} [mimeType]
 * @property {number} [size]
 * @property {string} [localUrl]
 */

/**
 * `GET /attachments/limits`: what a message may carry now.
 * @typedef {object} AttachmentLimits
 * @property {boolean} images whether the assistant reads pictures
 * @property {string[]} [imageTypes]
 * @property {number} [maxImages]
 * @property {number} [maxImageBytes]
 * @property {number} [maxImagePixels]
 * @property {number} [imageTokens]
 * @property {number} [maxTextTokens]
 * @property {number} [maxTextBytes]
 * @property {string[]} [documentTypes] the documents it reads, by their media type
 * @property {number} [maxDocumentBytes]
 */

/**
 * A file as it will be uploaded.
 * @typedef {object} PreparedAttachment
 * @property {"image" | "text" | "document"} kind
 * @property {Blob} blob
 * @property {string} name
 * @property {string} mimeType
 * @property {number} [width]
 * @property {number} [height]
 * @property {number} [tokens] a text file's size in assistant tokens
 */

/**
 * The outcome of preparing a file: what to upload, or a sentence for the person.
 * @typedef {Partial<PreparedAttachment> & { error?: string }} PreparedOrError
 */

/**
 * One attachment waiting in the composer.
 * @typedef {object} ComposerAttachment
 * @property {string} key
 * @property {"image" | "text" | "document"} [kind]
 * @property {string} name
 * @property {string} [previewUrl]
 * @property {"preparing" | "uploading" | "ready" | "error"} status
 * @property {number} progress 0 to 1
 * @property {string} [error]
 */

// ---------- memory, commands, tools, push, speech ----------

/**
 * One memory of the person's: a line the assistant saved, or what the person wrote or kept.
 * @typedef {object} Memory
 * @property {string} key
 * @property {string} summary the entry's one line
 * @property {string} [body] the whole of what was kept: a note's detail, or the text read from what was shared
 * @property {string} [until] the last day it holds, `yyyy-MM-dd`; absent when it holds until it is forgotten
 * @property {boolean} [expired] whether `until` has passed
 * @property {boolean} [always] whether every turn reads it; otherwise it is read when a message needs it
 * @property {MemoryFileInfo[]} [files] the files kept with it
 * @property {boolean} [read] whether its pictures are read; true for an entry with none
 * @property {string} [proposedDay] the day a reading found something happens on, proposed as `until`, `yyyy-MM-dd`
 * @property {string} [writtenAt]
 * @property {"person" | "conversation" | "you"} [source] `person` for one the person wrote or kept, `conversation` for one the assistant saved; `you` is read as `person`
 * @property {string} [plugin]
 * @property {MemorySource} [from] the message, answer or result it came from; absent on one written by hand
 * @property {string} [conversation] the conversation it came from; absent on one written by hand
 * @property {boolean} [private] sealed by the device that wrote it
 * @property {boolean} [pastMayHold] a past conversation may still hold it once it is forgotten, because the assistant does not know the message it came from
 */

/**
 * A file kept with a memory entry.
 * @typedef {object} MemoryFileInfo
 * @property {string} id
 * @property {"image" | "text" | "document"} kind
 * @property {string} name
 * @property {string} mimeType
 * @property {number} size
 */

/**
 * Where a memory line came from.
 * @typedef {object} MemorySource
 * @property {"message" | "answer" | "result"} kind a message of the person, the assistant's answer the person kept, or the result of a call
 * @property {string} at when it was sent or written, an ISO string
 * @property {number} [recordId] the history entry that holds it
 * @property {string} [messageId] the id the message was sent with
 * @property {string} [title] the call a result is of
 */

/**
 * Where in a conversation the person kept an entry from, with Remember.
 * @typedef {object} MemoryShare
 * @property {string} conversation the conversation's id
 * @property {number} [recordId] the history entry of the turn whose message or answer it is; absent while that turn runs
 * @property {"message" | "answer"} kind
 */

/**
 * One saved entry the harness put beside a message (`memory.used`), and how it was found.
 * @typedef {object} MemoryUse
 * @property {string} key
 * @property {string} summary
 * @property {"words" | "meaning" | "both" | "link"} match how it was found: by its words, by meaning, by both, or placed because a document found by meaning links to it
 * @property {boolean} [knowledge] true for a section of the agent's knowledge, false or absent for the person's own memory
 */

/**
 * One turn of another conversation of the person's with the assistant: where something was said.
 * @typedef {object} PastTurn
 * @property {string} conversationId
 * @property {number} [recordId] the turn's history entry, which the conversation is opened at; absent when the conversation shows the turn no more
 * @property {string} title what the conversation is called; empty when it was erased
 * @property {string} at when the turn began, an ISO string
 * @property {string} [said] the start of what the person wrote in it, or of the reply when they wrote no words; absent when the turn may not be shown
 * @property {boolean} [deleted] the conversation was deleted since, so there is nothing to open
 */

/**
 * Whether the assistant searches its past conversations with the person, and how far it has read them.
 * @typedef {object} PastConversations
 * @property {boolean} on whether it does; it does until the person switches it off, which empties the search
 * @property {number} conversations how many conversations it can search
 * @property {string} [since] when the oldest thing it can find was said, an ISO string; absent when there is nothing
 * @property {{ read: number, of: number }} [reading] how many of the stored conversations it has read; absent once it has read them all
 */

/**
 * What a message may do with Remember: whether a message (or one of its pictures) is kept, and keeping it, a picture of
 * it or words selected in it; pressing it once kept opens the entry.
 * @typedef {object} RememberHandle
 * @property {(msg: Message, attachment?: AttachmentInfo) => boolean} kept whether the whole message, or the picture, is in the person's memory
 * @property {(msg: Message, part?: { attachment?: AttachmentInfo, text?: string }) => void} onRemember keeps the message, one picture of it or the selected words; opens the entry when it is already kept
 */

/**
 * One line a memory review wrote or removed.
 * @typedef {object} ReviewedLine
 * @property {string} key the memory's key
 * @property {string} text
 * @property {MemorySource} [from]
 */

/**
 * What the chat may do with the memory review lines it draws: forget a line it remembered, and open the memory page.
 * @typedef {object} ReviewHandle
 * @property {(line: ReviewedLine) => Promise<unknown>} [onForget] removes the memory the line wrote, through the memory route; rejects with a sentence
 * @property {() => void} [onOpenMemories] opens the memory page

/** @typedef {{ maxSummaryLength: number }} MemoryLimits */

/**
 * Where a write-up's text comes from.
 * @typedef {object} KnowledgeWriteUpSource
 * @property {string} title
 * @property {string} [address]
 * @property {string} [licence]
 * @property {string} [attribution] the line the licence requires under the section
 */

/**
 * One draft of a write-up: written by the assistant, kept out of the index until its write-up is confirmed.
 * @typedef {object} KnowledgeSection
 * @property {string} key
 * @property {string} heading the trouble or question as people say it
 * @property {string} text Markdown
 * @property {string} [subject] what the draft is about
 * @property {string} [kind] what the draft is for, a word an agent's tool asks its notes by
 * @property {string} [group] the source's title
 * @property {KnowledgeWriteUpSource} [source]
 * @property {boolean} draft always true: a confirmed section is a document of the agent's folder
 * @property {boolean} [out] a draft taken out during review
 * @property {string} [writeUp] the write-up the draft belongs to
 * @property {string} [differs] the heading of a document the draft disagrees with
 * @property {"assistant" | "person"} writtenBy
 * @property {string} [conversation] the conversation it was written in
 * @property {string} writtenAt ISO 8601
 */

/**
 * The drafts of one source, confirmed or discarded as one piece.
 * @typedef {object} KnowledgeWriteUp
 * @property {string} id
 * @property {string} title
 * @property {KnowledgeWriteUpSource} [source]
 * @property {string} [conversation] the conversation it was written in
 * @property {string} [leftOut] the write-up's own words on what it left out
 * @property {string} writtenAt ISO 8601
 * @property {KnowledgeSection[]} sections the drafts, taken-out ones included
 */

/** @typedef {{ writeUps: KnowledgeWriteUp[] }} KnowledgeDrafts */

/**
 * The body of a draft's write (`PUT /knowledge/drafts/{key}`). What it leaves out the draft keeps.
 * @typedef {object} KnowledgeWrite
 * @property {string} heading
 * @property {string} text
 * @property {string} [subject] an empty string clears it
 * @property {string} [kind] an empty string clears it
 * @property {{ title?: string, address?: string, licence?: string, attribution?: string }} [source] a draft's source is every draft's of its write-up
 * @property {boolean} [out] takes a draft out of its write-up, or puts it back
 */

/**
 * The page of the agent's knowledge that stands open.
 * @typedef {{ page: "sources" }
 *   | { page: "agents" }
 *   | { page: "source", source: string, path: string }
 *   | { page: "document", source: string, path: string }
 *   | { page: "edit", source: string, path: string }
 *   | { page: "writeUp", id: string }
 *   | { page: "draft", id: string, key: string }} KnowledgePage
 */

/**
 * Where the Knowledge view stands, as the chat holds it: the agent whose knowledge is open (null for the site's own),
 * and the page.
 * @typedef {object} KnowledgeView
 * @property {string | null} agent the agent opened from All agents; null for the site's own
 * @property {KnowledgePage} know
 */

/**
 * One agent of the host and what its knowledge holds (`GET /knowledge/agents`).
 * @typedef {object} KnowledgeAgent
 * @property {string} agent the agent's id
 * @property {string} title
 * @property {number} sources
 * @property {number} documents
 * @property {number} drafts
 */

/**
 * One source of an agent's knowledge: its own folder (`kind` "folder", id `folder`) or a directory of the machine added to it
 * (`kind` "directory", the engine's collection name as id).
 * @typedef {object} KnowledgeSource
 * @property {string} id
 * @property {"folder" | "directory"} kind
 * @property {string} [root] the directory's absolute path; absent for the agent's folder
 * @property {string} [subject] the label every document of the source carries
 * @property {string} [kindLabel] the kind label every document of the source carries
 * @property {number} folders
 * @property {number} documents
 * @property {number} read
 * @property {number} waiting
 * @property {number} failed
 * @property {string} [addedBy]
 * @property {string} [addedAt] ISO 8601
 * @property {string} [readAt] ISO 8601
 * @property {boolean} reading
 */

/**
 * An agent's sources (`GET /knowledge`).
 * @typedef {object} KnowledgeSourceList
 * @property {string} agent
 * @property {string} title
 * @property {KnowledgeSource[]} sources the agent's folder first
 * @property {number} drafts write-ups' drafts waiting to be confirmed
 */

/**
 * @typedef {object} KnowledgeBrowseEntry
 * @property {string} name
 * @property {string} path
 * @property {number} [files]
 * @property {boolean} added a source already, or inside or above one
 */

/**
 * The machine's directories under a path (`GET /knowledge/browse`).
 * @typedef {object} KnowledgeBrowse
 * @property {string} path
 * @property {string} [parent]
 * @property {KnowledgeBrowseEntry[]} entries
 */

/**
 * @typedef {object} KnowledgeFolder
 * @property {string} path relative to the source's root
 * @property {string} name
 * @property {number} documents
 * @property {string} [subject]
 * @property {string} [kind]
 */

/**
 * One file of a source, as a row.
 * @typedef {object} KnowledgeDocumentRow
 * @property {string} path relative to the source's root
 * @property {string} name
 * @property {"text" | "document" | "picture" | "video" | "other"} fileKind
 * @property {number} passages
 * @property {string} [subject]
 * @property {string} [kind]
 * @property {"read" | "waiting" | "failed"} state
 * @property {number} [size] bytes
 * @property {string} [day] ISO 8601 date of the file
 * @property {string} [place]
 * @property {string} [description] a picture's description, its first line
 * @property {"reader" | "operator"} [describedBy]
 * @property {string} [readAt] ISO 8601
 * @property {string} [editedBy]
 * @property {string} [editedAt] ISO 8601
 * @property {number} [pages]
 */

/**
 * A file or folder taken out of the knowledge, which stays on disk.
 * @typedef {object} KnowledgeRemoved
 * @property {string} path
 * @property {string} [removedBy]
 * @property {string} [removedAt] ISO 8601
 */

/**
 * A folder's contents (`GET /knowledge/sources/{source}/entries`).
 * @typedef {object} KnowledgeEntryList
 * @property {string} source
 * @property {string} path
 * @property {KnowledgeFolder[]} folders
 * @property {KnowledgeDocumentRow[]} documents
 * @property {KnowledgeRemoved[]} removed
 * @property {boolean} more more documents wait past `offset + limit`
 */

/**
 * @typedef {object} KnowledgePassage
 * @property {string} title the heading path
 * @property {string} text
 */

/**
 * @typedef {object} KnowledgeAttribution
 * @property {string} title
 * @property {string} [address]
 * @property {string} [licence]
 * @property {string} [credit]
 */

/**
 * One document and what the index holds of it (`GET /knowledge/sources/{source}/document`): a row's fields, with
 * `passages` the pieces the document is cut into.
 * @typedef {object} KnowledgeDocument
 * @property {string} path relative to the source's root
 * @property {string} name
 * @property {"text" | "document" | "picture" | "video" | "other"} fileKind
 * @property {KnowledgePassage[]} passages
 * @property {string} [subject]
 * @property {string} [kind]
 * @property {"source" | "folder" | "document"} [subjectFrom] where the subject comes from
 * @property {"source" | "folder" | "document"} [kindFrom] where the kind comes from
 * @property {"read" | "waiting" | "failed"} state
 * @property {number} [size] bytes
 * @property {string} [day] ISO 8601 date of the file
 * @property {string} [place]
 * @property {string} [readAt] ISO 8601
 * @property {string} [editedBy]
 * @property {string} [editedAt] ISO 8601
 * @property {number} [pages]
 * @property {KnowledgeAttribution} [attribution]
 * @property {string} [description]
 * @property {"reader" | "operator"} [descriptionBy]
 * @property {string} [descriptionModel]
 * @property {string} [descriptionAt] ISO 8601
 * @property {string} [markdown] the source text of a Markdown document of the agent's folder
 * @property {boolean} editable whether the document is a Markdown file of the agent's folder
 */

/**
 * The knowledge's calls, for one agent: the site's own, or one named in the All agents list.
 * @typedef {object} KnowledgeApi
 * @property {(opts?: CallOptions) => Promise<KnowledgeSourceList>} sources
 * @property {(path?: string, opts?: CallOptions) => Promise<KnowledgeBrowse>} browse the machine's directories under a path
 * @property {(add: { path: string, name?: string, subject?: string, kind?: string }) => Promise<KnowledgeSource>} addDirectory `name` is the source's id and the folder the model reads it at; refused 400 for a path that is no absolute existing directory or a name that breaks the rule, and 409 for a path that overlaps a source or a name the agent's sources hold
 * @property {(source: string) => Promise<null>} removeSource removes an added directory from the knowledge; the directory is untouched
 * @property {(source: string, path?: string) => Promise<null>} readSource reads a source again, or one file of it
 * @property {(source: string, query?: { path?: string, offset?: number, limit?: number }, opts?: CallOptions) => Promise<KnowledgeEntryList>} entries
 * @property {(source: string, path: string, opts?: CallOptions) => Promise<KnowledgeDocument>} document
 * @property {(source: string, labels: { path: string, subject?: string, kind?: string }) => Promise<null>} setLabels `path` "" is the source
 * @property {(source: string, path: string) => Promise<null>} removeEntry takes a file or folder out of the knowledge; it stays on disk
 * @property {(source: string, path: string) => Promise<null>} putBack
 * @property {(source: string, path: string, text: string) => Promise<null>} setDescription an operator's description of a picture or other file
 * @property {(source: string, path: string) => Promise<null>} clearDescription
 * @property {(path: string) => Promise<null>} newFolder in the agent's folder; refused 409 when taken
 * @property {(path: string, text: string) => Promise<KnowledgeDocumentRow>} newDocument in the agent's folder; refused 409 when taken
 * @property {(path: string, text: string) => Promise<KnowledgeDocumentRow>} saveDocument replaces a Markdown document of the agent's folder
 * @property {(blob: Blob, folder: string, name: string, opts?: { signal?: AbortSignal, onProgress?: (sent: number, total: number) => void }) => Promise<KnowledgeDocumentRow>} upload into the agent's folder, sent once; refused 409 when the name is taken
 * @property {(opts?: CallOptions) => Promise<KnowledgeDrafts>} drafts the write-ups waiting to be confirmed
 * @property {(key: string, write: KnowledgeWrite) => Promise<KnowledgeSection>} saveDraft
 * @property {(id: string, confirm: { folder: string }) => Promise<KnowledgeDocumentRow>} confirmWriteUp writes the write-up's kept drafts as one document into a folder of the agent's folder
 * @property {(id: string) => Promise<null>} discardWriteUp deletes every draft of a write-up
 */

/**
 * The body of a memory write.
 * @typedef {object} MemoryWrite
 * @property {string} summary
 * @property {string} [body]
 * @property {string | null} [until] the last day, `yyyy-MM-dd`; absent or null for none
 * @property {boolean} [always] whether every turn reads it; absent means it does
 * @property {string[]} [attachments] the ids of the person's uploads to keep with it, in place of its files; absent keeps them
 * @property {MemoryShare} [from] where a Remember kept it from
 */

/**
 * The host's models by their job (`GET /models`), for the people who run the host.
 * @typedef {object} ModelJobList
 * @property {ModelJobStatus[]} jobs
 * @property {ModelCard} [card] how the card is shared, as the broker reports it; absent when no broker answers
 */

/**
 * One job and what fills it.
 * @typedef {object} ModelJobStatus
 * @property {string} job `language`, `embedding`, `image-reader`, `image-generator`, `speech-recognition`, `voice` or `music-generator`
 * @property {string} plugin what fills it (`llama.cpp`, `tks-voice`, `none`, ...)
 * @property {string} [model] the model, when one is named
 * @property {boolean} [available] whether it can run now, as last measured; absent when never asked
 * @property {string} [reason] why it cannot, when it cannot
 */

/**
 * The card's memory as the broker divides it, in MiB.
 * @typedef {object} ModelCard
 * @property {number} [capacityMiB] the card's total; absent when the broker cannot read it
 * @property {number} headroomMiB
 * @property {ModelCardTenant[]} tenants
 */

/**
 * One tenant of the card.
 * @typedef {object} ModelCardTenant
 * @property {string} id
 * @property {"resident" | "queued"} policy resident tenants hold their budget always; queued ones while they run or stay loaded
 * @property {number} budgetMiB
 * @property {number} heldMiB what it holds now
 */

/**
 * One field of what a person set about themselves, as `GET /profile` lists the fields the agent reads. `type` is
 * `text`, `choice` (one of `options`), `date` (`yyyy-MM-dd`, or `MM-dd`), `time` (`HH:mm`), `hours` (`HH:mm-HH:mm`),
 * `place`, or a list: `people`, `places` or `pets`.
 * @typedef {object} PersonField
 * @property {string} key
 * @property {string} label what the field is called where it is shown
 * @property {"text" | "choice" | "date" | "time" | "hours" | "place" | "people" | "places" | "pets"} type
 * @property {string} [group]
 * @property {string} [question] how the assistant asks for the field
 * @property {string[] | null} [options] the values of a `choice` field
 * @property {boolean | null} [deviceOnly] the field stays on the device that holds it
 */

/**
 * One entry of a list field: a person (`relation`, `birthday`), a place (`address`) or a pet (`kind`).
 * @typedef {object} PersonEntry
 * @property {string} name
 * @property {string | null} [relation]
 * @property {string | null} [kind]
 * @property {string | null} [address]
 * @property {string | null} [birthday] `yyyy-MM-dd`, or `MM-dd` when the year is not known
 */

/**
 * A field that holds something: `value` for a field of one value, `entries` for a list.
 * @typedef {object} PersonFact
 * @property {string} key
 * @property {string | null} [value]
 * @property {PersonEntry[] | null} [entries]
 * @property {string} [writtenAt]
 */

/**
 * `GET /profile`: every field the agent reads, in the order they are shown, and those that hold something.
 * @typedef {object} PersonProfile
 * @property {PersonField[]} fields
 * @property {PersonFact[]} facts
 */

/** @typedef {{ value: string } | { entries: PersonEntry[] }} PersonFieldWrite The body of `PUT /profile/{key}`: a value, or every entry of a list. */

/**
 * A command the assistant lists for this caller.
 * @typedef {object} CommandInfo
 * @property {string} name
 * @property {string} description
 * @property {boolean} [mutates]
 * @property {string} [hint] what the words after the command are for, for one that takes the person's own
 * @property {{ name: string, description?: string, required?: boolean, values?: string[] | null }[]} [options]
 */

/**
 * `POST /commands/{name}`: `command` and `message`, plus whichever of the rest the command produced.
 * @typedef {object} CommandResult
 * @property {string} command
 * @property {string} message
 * @property {string} [conversationId]
 * @property {ConversationInfo} [conversation]
 * @property {boolean} [state] a switch's new position
 * @property {CompactResult} [compaction]
 * @property {CommandInfo[]} [commands]
 * @property {ToolInfo[]} [tools]
 * @property {Memory[]} [memories]
 */

/**
 * A tool of the assistant's catalog. `description` is written for the model.
 * @typedef {object} ToolInfo
 * @property {string} name
 * @property {string} description
 * @property {string} [class]
 * @property {boolean} [deferred]
 * @property {any} [parameters]
 */

/** @typedef {{ publicKey: string, enabled: boolean }} PushKey */
/** @typedef {{ endpoint: string, p256dh: string, auth: string }} PushSubscription */
/** @typedef {{ endpoints: string[] }} PushDevices */

/**
 * What an assistant's speech can do: asked before a microphone is offered.
 * @typedef {{ hear: boolean, speak: boolean }} SpeechCapabilities
 */
/**
 * `POST /speech/transcribe`: the words in a recording. An empty text is a quiet room.
 * @typedef {{ text: string }} Transcript
 */

/**
 * What the person may say beside requests: a name and the phrases that mean it.
 * @typedef {{ name: string, phrases: string[] }} VoiceCommandInfo
 */
/**
 * An open hands-free session (`PUT /voice`, `voice.opened`).
 * @typedef {object} VoiceSession
 * @property {string} sessionId
 * @property {string} conversationId the conversation every utterance of the session is spoken into
 * @property {"button" | "trigger"} opener
 * @property {string} openedAt
 * @property {boolean} speak
 * @property {"wav" | "pcm"} [speechFormat]
 * @property {VoiceCommandInfo[]} commands
 * @property {{ stopMs: number, fallbackMs: number }} [endpointing] present when the assistant judges where a turn ends: the page sends segments cut after `stopMs` of silence, and a settle after `fallbackMs` of quiet
 */
/**
 * What one utterance became (`POST /voice/utterances`, `voice.heard`); `say` is only in the answer to the call.
 * @typedef {object} VoiceOutcome
 * @property {string} utteranceId
 * @property {string} heard the transcript, or the text as sent
 * @property {"empty" | "close" | "stop" | "repeat" | "cancel" | "mute" | "unmute" | "muted" | "command" | "answer" | "unclear" | "question" | "steer" | "turn" | "pending" | "settled"} became `mute` and `unmute` are said about the microphone; `muted` is something said while muted, thrown away (`heard` is empty); `pending` is an utterance held for the words that continue it (`heard` is the words so far); `settled` is a provisional turn made final
 * @property {string} [turnId]
 * @property {string} [inputId]
 * @property {string} [requestId]
 * @property {{ name: string, args: Record<string, any> }} [command] a page's command to carry out
 * @property {string} [say] a short line for the client to say
 * @property {boolean} [provisional] the utterance is still open: a settle, or a segment that continues it, is expected; absent when final
 */

// ---------- confirmation ----------

/**
 * The body a surface hands `client.confirm`: the proposal's handle (as `token` or `handle`) and the
 * decision, `confirm` by default.
 * @typedef {object} ConfirmRequest
 * @property {string} [token]
 * @property {string} [handle]
 * @property {"confirm" | "decline" | "keep" | "undo"} [decision] `confirm` or `decline` for a proposal, `keep` or `undo` for a change or an edit
 * @property {string | null} [conversationId] the conversation it was made in, by which a change or an edit is found
 */

/**
 * The terminal `result` of a confirmation.
 * @typedef {object} ConfirmResult
 * @property {"result"} [type]
 * @property {string} handle
 * @property {"confirm" | "decline" | "keep" | "undo"} decision
 * @property {"confirmed" | "declined" | "failed" | "kept" | "undone"} status
 * @property {boolean} success
 * @property {string} text the outcome in words
 * @property {any} [card]
 */

/**
 * A confirmation's `progress` frame.
 * @typedef {{ type: "progress", label?: string, status?: string }} ConfirmProgress
 */

// ---------- the transcript ----------

/**
 * A file change a proposal carries, shown as a diff before it is accepted. A `currentContent` of null
 * with nothing omitted is a file that does not exist yet.
 * @typedef {object} FileChange
 * @property {string} path
 * @property {string} proposedContent
 * @property {string | null} [currentContent]
 * @property {"binary" | "unavailable" | string} [currentOmitted] why the "before" was held back
 */

/**
 * One tool row of an answer's Activity line.
 * @typedef {object} ToolRow
 * @property {string | number} id the call's id
 * @property {string} [tool] the tool's name
 * @property {string} label what the row is called: the call's title, else the frame's label, else the tool's name made readable
 * @property {string[]} [values] the call's argument values, which the label shows in bold where it holds them
 * @property {string} [cls] the tool's class: read, search, fetch, write or reversible
 * @property {{ name: string, file: string | null }} [skill] the skill a `use_skill` call loaded, and the file of it
 * @property {"pending" | "done" | "failed" | "refused"} state
 * @property {string} [callId] a stored call's own id, where the row's is another
 * @property {boolean} [printed] its result is what a command printed
 * @property {string} [summary] the text the model read
 * @property {any} [card] the call's structured result as the tool returned it, when the tool has a structured source
 * @property {string} [outcome] the tool's one line on what came of the call
 * @property {number} [durationMs] how long the call ran
 * @property {number} [startedAt] when a running call began, epoch ms, for its timer
 * @property {TodoItem[]} [todos] the whole todo list a finished `todowrite` call left; an empty one cleared it
 * @property {boolean} [allowedHere] the conversation's own rules let the call run without asking
 * @property {{ title: string }} [hook] the hook that stopped the call, which never ran
 * @property {SubagentCall} [subagent] on a `subagent` call, what it asked and the sub-agent it started
 * @property {string} [past] on a `search_conversations` call, what it looked for; empty for one that read on around a turn it knew
 */

/**
 * One item of the assistant's todo list.
 * @typedef {object} TodoItem
 * @property {string} content what is to be done
 * @property {"pending" | "in_progress" | "completed" | "cancelled"} status where it stands
 */

/**
 * What a picture job asks, and what it was drawn with once the harness has resolved it.
 * @typedef {object} ImageJob
 * @property {string} prompt what to draw
 * @property {string} [preset] the preset's id
 * @property {string} [aspect] `square`, `landscape` or `portrait`, when the job names no size
 * @property {number} [width] pixels
 * @property {number} [height] pixels
 * @property {number} [seed]
 * @property {number} [steps]
 * @property {number} [cfg]
 */

/**
 * What the form submits: a job with a value only where the person chose one.
 * @typedef {object} ImageJobBody
 * @property {string} prompt
 * @property {string} [preset]
 * @property {string} [aspect]
 * @property {number} [width]
 * @property {number} [height]
 * @property {number} [seed]
 * @property {number} [steps]
 * @property {number} [cfg]
 */

/**
 * A picture the assistant holds for a conversation, without its bytes.
 * @typedef {object} ImageInfo
 * @property {string} id
 * @property {string} conversationId
 * @property {"undecided" | "kept"} state
 * @property {string} createdAt
 * @property {string} [expiresAt] when an undecided picture is removed
 * @property {ImageJob} job the job with every choice made
 * @property {string} mimeType
 * @property {number} size
 */

/**
 * A picture as the transcript holds it: a job's course, and the picture once it is drawn. Whether the
 * picture is still there, and whether it was kept, is the conversation's list of pictures.
 * @typedef {object} PictureRef
 * @property {string | null} id the picture's id, once a frame has named it
 * @property {string | number | null} [callId] the call that asked for it, for a picture an answer drew
 * @property {ImageJob} job
 * @property {"pending" | "queued" | "drawing" | "ready" | "failed"} status
 * @property {number} [place] 1 is the next to run
 * @property {number} [step] the step being drawn; 0 is the models loading
 * @property {number} [of] the steps in all
 * @property {string} [reason] why a failed job drew nothing: invalid-job, unknown-preset, busy, unavailable, failed or cancelled
 * @property {string} [message] the harness's words for it
 * @property {ImageInfo} [image] the drawn picture
 */

/**
 * One style a job may name, and what a form needs to offer it.
 * @typedef {object} ImagePreset
 * @property {string} id
 * @property {string} label
 * @property {{ width: number, height: number }} square
 * @property {{ width: number, height: number }} landscape
 * @property {{ width: number, height: number }} portrait
 * @property {number} maxPixels
 * @property {number} defaultSteps
 * @property {number} defaultCfg
 */

/**
 * The bounds every job is held to.
 * @typedef {object} ImageLimits
 * @property {number} maxPromptLength
 * @property {number} minSteps
 * @property {number} maxSteps
 * @property {number} minCfg
 * @property {number} maxCfg
 * @property {number} minSide
 * @property {number} maxSide
 * @property {number} sideMultiple
 * @property {number} maxSeed
 * @property {number} [maxJobs] the jobs one person may have at once, when the assistant states it
 */

/**
 * `GET /images/presets`.
 * @typedef {object} ImagePresets
 * @property {boolean} available whether the host draws pictures now
 * @property {ImagePreset[]} presets the first is the default
 * @property {ImageLimits} limits
 * @property {number} undecidedDays how long an undecided picture lasts
 */

/**
 * `POST /images`.
 * @typedef {object} ImageRequest
 * @property {string} conversationId
 * @property {ImageJobBody} job
 */

/**
 * A skill the assistant's product registered, as `GET /skills` lists it.
 * @typedef {{ name: string, description: string }} SkillInfo
 */

/**
 * A change the assistant made to the person's memory during a turn, from its `remember` or `forget`.
 * @typedef {{ action: "remembered" | "forgotten", key: string, summary: string }} MemoryNote
 */

/**
 * One step a long-running tool reported.
 * @typedef {{ key: string, label: string, status: "active" | "done" }} StepRow
 */

/**
 * One line of a verdict.
 * @typedef {{ label?: string, detail?: string, status?: "pass" | "ok" | "success" | "warn" | "fail" | "danger" }} VerdictLine
 */

/**
 * One entry of a transcript. `role` says which of the fields below it uses; a product's own roles are
 * drawn by `renderEntry` and carry whatever fields the product sets.
 *
 * - `user`: `content`, `ts`, `attachments`.
 * - `assistant`: `content`, `thinking`, `tools`, `steps`, `steers`, `cards`, `pendingCards`, `memories`, `usage`, `turnId`,
 *   `feedback`, `ts`, `startedAt`, `endedAt`, `live`, `error`, `errorText`, `waiting`, `compacting`.
 * - `command`: a proposed action: `cmdId`, `verb`, `subject`, `target`, `summary`, `confirm`, `token`
 *   (the handle that redeems it), `file`, `expiresAt`, `state`, and a product's `subjectId`,
 *   `subjectResource`, `instanceName`, `reason`, `draftYaml`, `bpState`. The thread folds its outcome
 *   in as `verify`.
 * - `verify`: what a confirmed action came to: `id`, `cmdId`, `action`, `state`, `result`, `progress`, `at`.
 * - `question`: `id`, `questions`, `state`.
 * - `branchFrom`: where a branch parted from its original: `from` (a `BranchedFrom`).
 * - `branchTo`: where the original parted into branches, under the message each was sent from: `branches`.
 * - `system`, `scope`, `checkpoint`, `toggle`, `day`: events about the conversation: `kind`, `label`,
 *   `name`, `toggle`, `on`, `at`.
 * - `commandHelp`, `commandTools`: the cards `/help` and `/tools` leave: `commands`, `tools`.
 *
 * @typedef {object} Message
 * @property {string} role which entry this is: `user`, `assistant`, `command`, `verify`, `question`, `ask`, `system`, `scope`, `checkpoint`, `toggle`, `day`, `review`, `rule`, `commandHelp`, `commandTools`, or a product's own
 * @property {string} [content] the entry's text
 * @property {number} [ts] epoch ms
 * @property {number | string} [at] epoch ms, or an ISO string as a stored entry carries it
 * @property {boolean} [live] part of a turn still running
 * @property {AttachmentInfo[]} [attachments] the pictures and files a user turn carries
 * @property {boolean} [edited] a user turn sent again after the conversation was rewound to it: drawn as Edited
 * @property {boolean} [commandReply] an answer that is a command's reply, which has no actions
 * @property {boolean} [voiceLine] an assistant line a voice session that does not speak shows as text; this surface's own, kept when the conversation is read again
 * @property {string} [thinking] the reasoning the assistant streamed ahead of its answer
 * @property {(ToolRow & Partial<ToolInfo>)[]} [tools] an answer's tool rows; `commandTools` lists the assistant's tools here
 * @property {TodoItem[]} [todos] the todo list an agent told beside its calls, whole; empty when it was cleared
 * @property {(AttachmentInfo & { replyAt?: number })[]} [shown] the pictures the agent put in its answer, each after `replyAt` characters of it
 * @property {PlanPage} [plan] the plan the agent wrote as a page
 * @property {FormField[]} [fields] on a `form`, what is asked for
 * @property {string} [url] on a `form`, the page to open
 * @property {Record<string, any>} [given] on a `form`, what the person answered, by field name
 * @property {"info" | "warning" | "error"} [severity] on a `word`, how much it weighs
 * @property {string} [description] on a `word`, the rest of it
 * @property {string} [icon] on a `setting`, its icon
 * @property {StepRow[]} [steps] the progress steps of a stepping tool, checked off as they finish
 * @property {SteerNote[]} [steers] the messages the person steered into the turn while it ran, in the order they reached it
 * @property {GateNote[]} [gates] the times a stop gate sent the answer's reply back
 * @property {RewriteNote[]} [rewrites] the times a check had the answer written again
 * @property {HookBreak} [brokenBy] on an answer cut off by a hook that broke, which one and why
 * @property {ResumeNote[]} [resumes] the times the answer's turn picked up after a restart of the assistant
 * @property {MemoryUse[]} [memoryUses] the saved entries the harness put beside the message the answer is to
 * @property {PastTurn[]} [pastFound] the turns of other conversations the harness put beside the message the answer is to
 * @property {PastTurn[]} [past] the turns of other conversations the answer drew on, drawn as cards under it
 * @property {boolean} [unattended] an answer nobody started, such as a monitor's wake
 * @property {TurnSource} [source] on a wake's message and its answer, what started the turn: the message is drawn as the source's card
 * @property {MonitorInfo[]} [monitors] the monitors an answer's calls made, drawn as cards under it
 * @property {SubagentInfo[]} [subagents] the sub-agents an answer's calls started, drawn as cards under it and read live
 * @property {ReviewedLine[]} [remembered] on a `review` entry, what a memory review wrote down
 * @property {ReviewedLine[]} [forgotten] on a `review` entry, what a memory review removed
 * @property {boolean} [silent] an unattended answer that had nothing to tell the person; the transcript folds it into a quiet line
 * @property {"stopped" | "cutoff" | "capHit" | "unfinished"} [ended] how an answer that did not simply finish ended: the person stopped it, a call nobody answered cut it off (it can be continued), it stopped part-way (it can be resumed), or it stopped itself
 * @property {boolean} [continues] an answer that carries on a cut-off one: the person said nothing, so no message of theirs stands before it
 * @property {boolean} [allowed] on a rule line, whether the rule was allowed or taken back
 * @property {string} [permission] on a rule line, the permission it names, `*` for every ask; on an ask with a `rule`, the permission it asks for
 * @property {string} [answeredFrom] on an ask, the surface that answered it, named as a person reads it
 * @property {number} [repliedAt] on an ask, epoch ms it was answered, when the assistant states it
 * @property {number} [heldUntil] epoch ms the notification of an unattended answer, or of an ask, is held until, for the person's quiet hours
 * @property {boolean} [reasked] an ask put again because what it will do changed since the person answered
 * @property {string} [rule] on an ask of a command that asks whatever was allowed, the rule it met
 * @property {boolean} [everyTime] an ask that is put every time, whatever the rules say, and so has no Always allow
 * @property {boolean} [signIn] the turn failed because the person's grant ended, which signing in again mends
 * @property {ChatCardData[]} [cards] cards drawn under the finished answer
 * @property {ChatCardData[]} [pendingCards] cards held back until the turn ends
 * @property {MemoryNote[]} [memories] what the assistant wrote down or forgot about the person during the turn
 * @property {PictureRef[]} [pictures] the pictures an answer's calls drew, drawn as cards under it
 * @property {PictureRef} [picture] the picture a user turn is: a job the person's form submitted, drawn as a tile under their bubble
 * @property {Usage} [usage] what the context window held when the turn ended
 * @property {number} [turnId] the record id feedback names
 * @property {{ rating: "up" | "down", note: string | null } | null} [feedback] the person's rating of the answer, with an optional note; null when unrated
 * @property {number} [startedAt] epoch ms the turn began
 * @property {number} [endedAt] epoch ms the turn ended; with `startedAt` it gives the duration the activity line shows
 * @property {boolean} [recorded] on an answer of the history whose end carries no time: it has ended all the same
 * @property {boolean | string} [error] the turn ended in failure; on a proposal or a change, why the decision sent did not go through
 * @property {string} [errorText] the reason a failed turn states under its text
 * @property {number} [waiting] turns ahead of this one
 * @property {"clearing" | "summarizing"} [compacting] the stage of a context compaction in progress
 * @property {string} [cmdId] correlates a proposal with its outcome
 * @property {string} [conversationId] the conversation that holds a proposal, change or edit this conversation inherits; a decision on it is taken there
 * @property {BranchedFrom} [from] what a `branchFrom` entry marks
 * @property {BranchTo[]} [branches] what a `branchTo` entry lists
 * @property {string} [verb] what a proposed action does, as the assistant names it
 * @property {string} [subject] what a proposed action acts on, as a name
 * @property {string | null} [subjectId] the identifier of a proposal's subject
 * @property {string} [subjectResource] the kind of resource a proposal's subject is
 * @property {string} [target] where a proposed action lands, named for the person
 * @property {string} [summary] the sentence that says what a proposed action will do
 * @property {string | null} [confirm] the sentence the action is offered with
 * @property {string | null} [reason] why the assistant proposed the action
 * @property {string | null} [instanceName] the name of the instance a proposal concerns
 * @property {FileChange | null} [file] the file change a proposal would save
 * @property {string | null} [token] the handle that redeems the action
 * @property {string | null} [draftYaml] a draft's content a proposal offers for review
 * @property {"proposed" | "verifying" | "verified" | "failed" | "superseded"} [bpState] where a blueprint proposal stands: proposed, being verified, verified, failed or replaced by a newer one
 * @property {string | null} [expiresAt] when an unanswered proposal lapses, as an ISO string
 * @property {ChangeEdit[]} [edits] what a change edited
 * @property {string | null} [outcome] what a decided change or edit came to, in words: why it failed, or what was put back
 * @property {"keep" | "undo"} [decision] the decision sent on a change or an edit
 * @property {string} [state] a proposal's `proposed`, `confirmed`, `declined` or `expired`; a change's or an edit's `proposed` (undecided), `deciding`, `kept`, `undone` or `failed`; a verify's `pending` or `done`; a question's `open`, `answered` or `asked`; an ask's `open`, `once`, `always`, `reject` or `ended`
 * @property {boolean} [auto] a proposal that ran without being asked
 * @property {Message} [verify] a proposal's outcome, folded in by the thread
 * @property {string | number} [id] names a verify or question entry
 * @property {{ label: string, verb?: string, serverName?: string }} [action] how an outcome names its action: the label, and optionally the verb and the server it ran against
 * @property {Verdict} [result] what a confirmed action came to, in the product's words
 * @property {string | null} [progress] the latest step of a pending action
 * @property {Question[]} [questions] the questions an asked `question` entry holds
 * @property {string} [requestId] the ask an `ask` entry draws
 * @property {string | null} [waitsIn] the turn an ask waits in, when the frame that told of it named one
 * @property {string} [tool] the tool whose call an `ask` entry asks for
 * @property {string} [title] the action an `ask` entry asks to take, as a person reads it
 * @property {string | null} [message] what the person wrote with an ask's rejection
 * @property {string | number} [toolId] on a change or an edit, the id of the call that made it, which is its row's id in its answer's `tools`
 * @property {string} [kind] `assistant-down` on a `system` entry, the line saying the assistant stopped answering, which goes when it is back; `proposal`, `change` or `edit` on a `command` entry
 * @property {string} [label] the words of an event line, or the heading of a `/help` or `/tools` card
 * @property {string} [name] the assistant a `scope` entry names
 * @property {"thinking"} [toggle] which switch a `toggle` entry records
 * @property {boolean} [on] where the switch a `toggle` entry records now stands
 * @property {CommandInfo[]} [commands] the commands a `/help` card lists
 * @property {any} [field] a product's own fields ride on its own roles
 */

/**
 * A conversation as this browser holds it: a cache of what the assistant holds, which is the record.
 * @typedef {object} Conversation
 * @property {string} id
 * @property {string} title
 * @property {Message[]} messages
 * @property {number} [created] epoch ms
 * @property {number} [lastActivity] epoch ms
 * @property {number} [turns]
 * @property {boolean} [think]
 * @property {string} [hostId] the assistant that holds it
 * @property {boolean} [remote]
 * @property {boolean} [loaded] whether the transcript has been fetched
 * @property {boolean} [stale] whether the transcript is known to be behind
 * @property {BranchedFrom} [branchedFrom] the conversation this one is a branch of
 * @property {SubagentInfo} [subagent] what this conversation is as a sub-agent; absent on a conversation that is not one
 * @property {number} [subagentsWorking] the sub-agents of this conversation that work or wait on the person
 * @property {boolean} [subagentAsking] one of them has an ask waiting
 */

/**
 * A card a product draws from a tool result. Opaque to the chat: only the profile's `adaptCard` and
 * the site's `renderCards` read it.
 * @typedef {any} ChatCardData
 */

// ---------- what a site passes to Chat ----------

/**
 * The assistant addressed.
 * @typedef {object} AssistantHost
 * @property {string} id
 * @property {string} name
 * @property {string} [title]
 */

/**
 * The words of the header badge in each standing the chat measures; a standing left out is worded in
 * English.
 * @typedef {object} ConnectionLabels
 * @property {string} [none] there is no assistant addressed
 * @property {string} [checking] the first answer of `/health` is awaited
 * @property {string} [connected] the assistant answers and its profile is registered
 * @property {string} [unavailable] it does not answer, or its profile is not registered
 */

/**
 * A proposed action as the product words it.
 * @typedef {object} ProposalView
 * @property {{ label: string, icon?: string, tone?: "info" | "danger" | string }} meta
 * @property {string} [target]
 * @property {string} targetName
 * @property {boolean} [runnable] false draws a disabled button
 * @property {string} [unavailable] why it cannot run here
 * @property {string} [title] names the action when label and target do not read
 * @property {import("react").ReactNode} [body] what the action does, drawn in the card under its title, in place of the summary line
 * @property {string | null} [sub] the line under the title in place of the summary; null draws none
 * @property {string} [declineLabel] the Decline button's words
 */

/**
 * An ask as the product words it; whatever it leaves out is the ask's own.
 * @typedef {object} AskView
 * @property {string} [title] names the action in place of the ask's title
 * @property {string | null} [sub] the line under the title in place of the summary; null draws none
 * @property {import("react").ReactNode} [body] what the action does, drawn in the card under its title
 * @property {string} [icon] a Lucide name for the card while it waits
 */

/**
 * What a confirmed action came to, in the product's words.
 * @typedef {object} Verdict
 * @property {boolean} ok
 * @property {"warn" | "danger"} [tone] when not ok: it ran but the end state was not seen, or it did not run
 * @property {string} headline
 * @property {VerdictLine[]} [lines]
 * @property {number | string} [at]
 */

/**
 * What a product shows of its own: cards, and how a proposed action reads.
 * @typedef {object} Profile
 * @property {(result: any) => ChatCardData | null} adaptCard a tool result to a card for `renderCards`, or null
 * @property {(verb: string) => string} proposalLabel what a proposed action is offered as, absent its own sentence
 * @property {(msg: Message) => ProposalView} proposal the card and the outcome of a proposed action
 * @property {(msg: Message) => AskView} [ask] how an action a running call asks to take reads; absent, the ask's own title and summary
 * @property {(msg: Message, targetName: string, response: Partial<ConfirmResult> | null) => Verdict} verdict the outcome of a confirmed action
 */

/**
 * What the renderers a site passes may do to the conversation.
 * @typedef {object} ChatApi
 * @property {((msg: Message) => void) | null} run confirms a proposal; null while a transcript is under review
 * @property {(updater: Message[] | ((messages: Message[]) => Message[])) => void} setMessages patches the open transcript
 * @property {() => AssistantClient | null} client the open assistant's client
 * @property {boolean} [readOnly] set while a transcript is under review
 */

/**
 * What every block inside a chat reads through `useChat()`.
 * @typedef {object} ChatHandle
 * @property {"page" | "panel"} layout
 * @property {boolean} empty whether the open conversation has nothing in it yet
 * @property {boolean} usable whether the assistant is answering
 * @property {AssistantHost | null} assistant
 * @property {string} input what the composer holds
 * @property {string} greeting
 * @property {string} noAssistant
 * @property {Suggestion[]} suggestions
 * @property {Conversation[]} conversations
 * @property {string | null} activeId
 * @property {(text: string) => void} ask sends `text` as the next turn
 * @property {(text: string) => void} draft puts `text` in the composer and focuses it
 * @property {() => void} newChat opens an empty conversation
 * @property {(id: string) => void} open opens a conversation
 * @property {() => AssistantClient | null} client
 */

/**
 * A slot's content: a node, or a function of the chat's handle returning one.
 * @typedef {import("react").ReactNode | ((chat: ChatHandle) => import("react").ReactNode)} Slot
 */

/**
 * The places in the chat's frame a site fills; an empty place draws the chat's own block.
 * @typedef {object} ChatSlots
 * @property {Slot} [start] the empty conversation's column
 * @property {Slot} [aboveComposer] a row over the composer
 * @property {Slot} [headerActions] buttons in the header, before the chat's own
 * @property {Slot} [history] the head of the conversation list
 */

/**
 * An opening suggestion: its words, or `{ text, icon }` with a Lucide icon name.
 * @typedef {string | { text: string, icon?: string }} Suggestion
 */

/**
 * What a conversation's switches say in each state.
 * @typedef {{ on: string, off: string }} ToggleCopyPair
 * @typedef {{ thinking: ToggleCopyPair }} ToggleCopy
 */

/**
 * A transcript under review: the person's conversation named as the site's review listing names it.
 * @typedef {object} Review
 * @property {string} hostId
 * @property {{ id: string, title?: string, turnCount?: number, deleted?: boolean, user?: { displayName?: string, userId: string } } | null} conversation
 */

/**
 * The chat's own address for an assistant: `{ id, name, title }` plus the picker's call.
 * @typedef {object} HostPickerProps
 * @property {AssistantHost[]} hosts
 * @property {AssistantHost | undefined} current
 * @property {(id: string) => void} onSelect
 */

// ---------- the client ----------

/**
 * Every failure of a client call. `code` and `status` are the HTTP status, or `"ECONNREFUSED"` when the
 * assistant could not be reached; `envCode` is the refusal's own code (`queue-full`); `userMessage` is
 * the sentence the refusal's body carries, which a surface shows as it stands (empty when the response held none).
 * @typedef {Error & { code: number | string, status?: number, envCode?: string | null, userMessage: string }} AssistantError
 */

/**
 * @typedef {object} AssistantSession The site's sign-in session, in the shape of `@thekrystalship/auth-client` 0.2 and later.
 * @property {(options?: { force?: boolean }) => Promise<string | null>} fresh a bearer valid for a call, renewed when near its end, and with `force` renewed whatever its expiry says; rejects or answers nothing when nobody is signed in
 */

/**
 * @typedef {object} AssistantClientOptions
 * @property {string | (() => string)} baseUrl the assistant's origin, absolute, asked on every call when a function
 * @property {AssistantSession} session the site's sign-in session: its bearer is the credential of every call to the assistant, which is another origin and sees no cookie
 * @property {string} [agent] the id of the agent the site's assistant is; `health()` asks `GET /health?agent=<id>` with it
 */

/**
 * The assistant's `GET /agent`: the agent the person's site token reaches.
 * @typedef {object} AgentInfo
 * @property {string} id
 * @property {string} name
 * @property {string} [profileHash] the profile its turns run under; absent while the assistant holds no definition of it
 * @property {string} [readAt] when its definition was last read
 * @property {false} [memory] written only as `false`: the agent keeps no memory, so its Memory page holds the search of past conversations alone; absent means it has
 * @property {false} [pastConversations] written only as `false`: the assistant searches no past conversations, so there is no switch; absent means it does
 */

/**
 * What an assistant's `GET /health` answers.
 * @typedef {object} AssistantHealth
 * @property {string} status `ok` while the assistant is up
 * @property {boolean} registered whether the harness holds the definition of every agent it serves, or of the one asked for with `?agent=`
 * @property {Record<string, string>} [agents] the hash of the profile each agent runs under, absent while the harness holds none
 */

/**
 * What a thread may do with the pictures in it.
 * @typedef {object} PictureHandle
 * @property {(image: ImageInfo) => Promise<Blob>} [load] Reads a picture's bytes with the person's credential.
 * @property {Map<string, ImageInfo> | null} listed The pictures the conversation holds by id; null before they are read, when a drawn picture stands as it was drawn.
 * @property {(job: ImageJob) => void} [onAgain] Opens the form on a job; absent, a picture has no button.
 * @property {(imageId: string) => void} [onCancel] Withdraws a job that has not drawn its picture; absent, a pending job has no cancel.
 */

/**
 * A page of the chat's own, by the name a site's frame opens it with.
 * @typedef {"memory" | "about" | "monitors" | "notifications" | "skills" | "tools" | "permissions"} ChatPage
 */

/**
 * What waits on the person beside the conversation on screen.
 * @typedef {object} ChatWaiting
 * @property {number} asks Conversations in which something was asked of them.
 * @property {number} answers Conversations with an answer they have not seen.
 * @property {number} notifications Unread notifications.
 */

/**
 * What the assistant keeps of a person, for the site's agent alone.
 * @typedef {object} Holdings
 * @property {number} conversations
 * @property {number} attachments The files and pictures in their conversations.
 * @property {number} memories
 * @property {number} memoryFiles
 * @property {number} monitors The monitors that stand.
 * @property {number} bytes What their files take.
 * @property {number} [limitBytes] The most their files may take; absent when there is no limit.
 */

/** @typedef {{ signal?: AbortSignal }} CallOptions */
/** @typedef {{ signal?: AbortSignal, once?: boolean }} RequestOptions */

/**
 * @typedef {object} AssistantClient
 * @property {(method: string, path: string, body?: any, opts?: RequestOptions) => Promise<any>} request a route of the assistant's beside the typed calls, as the notification routes are read
 * @property {(opts?: CallOptions) => Promise<AssistantHealth>} health the assistant's own `/health`, asked with no credential
 * @property {(opts?: CallOptions) => Promise<SpeechCapabilities>} speech
 * @property {(opts?: CallOptions) => Promise<any>} wakeSpeech
 * @property {(pcm: ArrayBuffer, opts?: CallOptions) => Promise<Transcript>} transcribe 16 kHz mono signed 16-bit PCM
 * @property {(text: string, opts?: CallOptions & { format?: "wav" | "pcm", markdown?: boolean }) => Promise<Blob>} say a line in the assistant's voice; `markdown` says the text is a reply as written, which the assistant reduces to speech
 * @property {(body: { conversationId: string, opener: "button" | "trigger", speak?: boolean, speechFormat?: "wav" | "pcm", endpointing?: "harness" }) => Promise<VoiceSession>} [openVoice] opens the hands-free session on a conversation, moving the one that stood; a client without the voice calls offers no session
 * @property {(opts?: CallOptions) => Promise<VoiceSession | null>} [voice] the open session, or null when none is
 * @property {() => Promise<null>} [closeVoice] closes the session
 * @property {() => Promise<null>} [voiceAlive] says the page is still there; sent at least every 30 s while a session is open
 * @property {(input: ArrayBuffer | ArrayBufferView | { text?: string, language?: string, continues?: string, muted?: boolean }, opts?: CallOptions & { continues?: string, muted?: boolean }) => Promise<VoiceOutcome>} [utterance] what the person said, as 16 kHz mono signed 16-bit PCM or as text; answers what it became. `continues` names the utterance a recording or text carries on (`opts.continues` for a recording); `{ continues }` alone is a settle. `muted` (`opts.muted` for a recording) says it was heard while the session is muted by voice. An error with `envCode` `voice-closed` says the session is gone
 * @property {(opts?: CallOptions) => Promise<ConversationInfo[]>} conversations
 * @property {(id: string, opts?: CallOptions) => Promise<ConversationDetail>} conversation
 * @property {(id: string) => Promise<null>} [deleteConversation] a client without it offers no Delete
 * @property {(id: string, title: string) => Promise<any>} [renameConversation] names a conversation; a client without it offers no Rename
 * @property {(id: string, opts?: CallOptions) => Promise<ShellCommand[]>} [conversationShell] the commands that run in a conversation and those of its background that ended lately; a client without it shows no command at work
 * @property {(id: string, commandId: string, after: number, opts?: CallOptions) => Promise<ShellOutput>} [shellOutput] what one printed from a point on
 * @property {(id: string, commandId: string) => Promise<any>} [stopShell] ends one alone; refused 404 when it already ended
 * @property {(id: string) => Promise<AgentSetting[]>} [settings] the settings the agent names for a conversation, `""` for one not begun; a client with it has them stand in place of Thinking
 * @property {(id: string, settingId: string, value: string | boolean) => Promise<AgentSetting[]>} [setSetting] changes one, answered with the whole list
 * @property {(id: string, requestId: string, answer: FormAnswer) => Promise<any>} [answerForm] answers a form the agent asks for; a page is accepted as it is opened
 * @property {{ asked: () => SignInAsk | null, subscribe: (listener: () => void) => () => void, start: (methodId: string) => Promise<unknown>, cancel: () => void }} [signIn] an agent that signs the person in itself: whether it asks, and doing so
 * @property {(id: string, body: { conversationId?: string, throughRecordId?: number }) => Promise<ConversationInfo>} [branchConversation] starts a fork of a conversation that keeps its turns through `throughRecordId`; a client without it offers no Fork
 * @property {(id: string) => Promise<CompactResult>} [compact] a client without it offers no Compact
 * @property {(id: string, opts?: RequestOptions) => Promise<import("./contextView.js").ContextReport>} context what the conversation's context window holds, line by line
 * @property {(id: string, opts?: { signal?: AbortSignal }) => Promise<PendingInput[]>} inbox the messages a conversation's inbox holds, oldest first
 * @property {(id: string, inputId: string, delivery: "steer" | "queue") => Promise<any>} [changeInput] switches a held message between steering the running turn and waiting for a turn of its own; a client without it offers no Send now
 * @property {(id: string, inputId: string) => Promise<any>} cancelInput cancels a held message; one already delivered is left as it is
 * @property {(id: string, opts?: CallOptions) => Promise<ConversationRule[]>} [conversationRules] a conversation's own rules, in the product's order with `*` last; a client without it, and a conversation with none, offers no Rules here
 * @property {(id: string, permission: string, allowed: boolean) => Promise<ConversationRule[]>} [setConversationRule] allows one of a conversation's rules or takes it back, answered with the whole list
 * @property {(opts?: CallOptions) => Promise<MonitorInfo[]>} [monitors] every standing monitor of the person's, soonest first, then those ended in the last day; a client without the monitor calls offers no monitors
 * @property {(conversationId: string, opts?: CallOptions) => Promise<MonitorInfo[]>} [conversationMonitors] a conversation's monitors, ended ones included, oldest first
 * @property {(monitorId: string) => Promise<null>} [stopMonitor] stops a standing monitor; refused 404 when none stands
 * @property {(opts?: CallOptions) => Promise<ToolSwitchInfo[]>} [toolSwitches] every tool the agent's model may be offered, with its switch; refused 403 for anyone but the host's operators
 * @property {(name: string, on: boolean) => Promise<ToolSwitchInfo[]>} [switchTool] switches one tool for every person of the agent, answered with the whole list
 * @property {(opts?: CallOptions) => Promise<HookList>} [hooks] the agent's hooks; refused 403 for anyone but the host's operators
 * @property {(name: string, on: boolean) => Promise<HookList>} [switchHook] switches one for every person of the agent
 * @property {(hook: HookWrite, name?: string) => Promise<HookList>} [writeHook] writes a hook, or the one of that name again
 * @property {(name: string) => Promise<HookList>} [removeHook] removes one an operator wrote
 * @property {(trial: HookTry) => Promise<HookTried>} [tryHook] tries a hook as it stands in the form, keeping nothing; a script does run
 * @property {(id: string, turnId: number, body: FeedbackBody) => Promise<null>} feedback
 * @property {(opts?: CallOptions) => Promise<CommandInfo[]>} commands
 * @property {(name: string, body?: { conversationId?: string, argument?: string }) => Promise<CommandResult>} runCommand sent once
 * @property {(opts?: CallOptions) => Promise<ToolInfo[]>} tools
 * @property {(opts?: CallOptions) => Promise<SkillInfo[]>} [skills] what the assistant knows how to do; a client without it offers no Skills page
 * @property {(opts?: CallOptions) => Promise<Memory[]>} memories
 * @property {(opts?: CallOptions) => Promise<MemoryLimits>} memoryLimits
 * @property {(key: string, memory: MemoryWrite) => Promise<Memory>} writeMemory
 * @property {(key: string) => Promise<null>} deleteMemory
 * @property {(key: string, fileId: string, opts?: CallOptions) => Promise<Blob>} [memoryFile] a file kept with an entry
 * @property {(key: string) => Promise<Memory>} [readMemory] reads an entry's pictures now
 * @property {(key: string, answer: { accept: boolean, day?: string }) => Promise<Memory>} [answerMemoryProposal] answers the day a reading proposed
 * @property {(key: string) => Promise<Memory>} [endMemory] ends an entry today
 * @property {(opts?: CallOptions) => Promise<PastConversations>} [pastConversations] how the search of the person's past conversations stands; a client without it offers no switch
 * @property {(on: boolean) => Promise<PastConversations>} [switchPastConversations] switches that search; off empties it, on reads what is stored again
 * @property {(opts?: CallOptions) => Promise<KnowledgeSourceList>} [knowledge] the site's agent's knowledge sources; refused 403 for a person who does not run the host, which is how the chat learns who may open it
 * @property {(opts?: CallOptions) => Promise<KnowledgeDrafts>} [knowledgeDrafts] the site's agent's write-ups waiting to be confirmed; refused 403 for a person who does not run the host
 * @property {(opts?: CallOptions) => Promise<{ agents: KnowledgeAgent[] }>} [knowledgeAgents] every agent the host serves, with what its knowledge holds
 * @property {(agent?: string) => KnowledgeApi} [knowledgeOf] the knowledge's calls for the site's own agent, or for the one named
 * @property {(opts?: CallOptions) => Promise<ModelJobList>} [models] the host's models; refused 403 for a person who does not run the host
 * @property {(opts?: CallOptions) => Promise<PersonProfile>} [profile] what the person set about themselves that this agent reads; a client without it offers no About you page
 * @property {(key: string, write: PersonFieldWrite) => Promise<PersonFact>} [writeProfileField] sets one field, answered with the fact as stored
 * @property {(key: string) => Promise<null>} [clearProfileField] clears one field
 * @property {(opts?: CallOptions) => Promise<PushKey>} pushKey the key a browser subscribes under, and whether the assistant sends pushes at all
 * @property {(opts?: CallOptions) => Promise<PushDevices>} pushDevices the endpoints registered for the caller
 * @property {(body: PushSubscription) => Promise<null>} pushSubscribe registers a browser's subscription with the assistant
 * @property {(body: { endpoint: string }) => Promise<null>} pushUnsubscribe removes the registration of one endpoint
 * @property {(opts?: CallOptions) => Promise<any>} reviewUsers
 * @property {(query?: string, opts?: CallOptions) => Promise<any>} reviewStats
 * @property {(person: string, opts?: CallOptions) => Promise<any>} reviewConversations
 * @property {(person: string, conversationId: string, opts?: CallOptions) => Promise<any>} reviewConversation
 * @property {(person: string, conversationId: string, attachmentId: string, opts?: CallOptions) => Promise<Blob>} reviewAttachment
 * @property {(opts?: CallOptions) => Promise<AttachmentLimits>} attachmentLimits
 * @property {(blob: Blob, name: string, opts?: { signal?: AbortSignal, onProgress?: (sent: number, total: number) => void }) => Promise<AttachmentInfo>} uploadAttachment sent once
 * @property {(conversationId: string, attachmentId: string, opts?: CallOptions) => Promise<Blob>} attachment
 * @property {(opts?: CallOptions) => Promise<AgentInfo>} [agentInfo] what `GET /agent` says of the agent the person's site token reaches; refused 503 while the assistant serves no such agent
 * @property {(opts?: CallOptions) => Promise<ImagePresets>} [imagePresets] the presets and limits of the picture form; refused 403 for a person who may not draw. A client without the picture calls offers no form
 * @property {(body: ImageRequest) => Promise<{ imageId: string }>} [submitImage] sent once
 * @property {(imageId: string) => Promise<null>} [cancelImage] withdraws a job that has not drawn its picture
 * @property {(conversationId: string, opts?: CallOptions) => Promise<ImageInfo[]>} [conversationImages] the pictures a conversation holds and those of its originals
 * @property {(conversationId: string, imageId: string, opts?: CallOptions) => Promise<Blob>} [image] a picture's bytes
 * @property {(person: string, conversationId: string, imageId: string, opts?: CallOptions) => Promise<Blob>} [reviewImage]
 * @property {(conversationId: string, imageId: string) => Promise<null>} [keepImage]
 * @property {(conversationId: string, imageId: string) => Promise<null>} [discardImage]
 * @property {(opts?: CallOptions) => Promise<OpenTurn[]>} turns
 * @property {(turnId: string, opts?: { onEvent?: (frame: Frame) => void, signal?: AbortSignal, after?: number, conversationId?: string }) => Promise<void>} follow reads a turn another surface opened; `conversationId` is the turn's, for a surface that reads no event stream and so has not been told of it
 * @property {(turnId: string) => Promise<null>} stopTurn sent once
 * @property {(body: TurnRequest, opts?: { onEvent?: (frame: Frame) => void, signal?: AbortSignal }) => Promise<void>} turn streams frames until the terminal `turn.final` or `turn.error`
 * @property {(turnId: string, requestId: string, body: { reply: "once" | "always" | "reject", message?: string | null }) => Promise<null>} [reply] answers an ask a call of the turn waits on; sent once
 * @property {(opts?: CallOptions) => Promise<PermissionList>} [permissions] what the person's turns may do without asking; a client without it offers no Permissions page
 * @property {(id: string) => Promise<null>} [removeApproval] withdraws a saved approval; sent once
 * @property {(rule: string, asks: boolean) => Promise<null>} [setAlwaysAsk] whether a kind of command that always asks still does in its project; refused for one that cannot be let go
 * @property {(opts?: CallOptions) => Promise<Holdings>} [holdings] what is kept of the person
 * @property {() => Promise<Holdings>} [deleteHoldings] deletes all of it, for good, and answers what is still there
 * @property {boolean} declines whether the confirm channel takes a decline
 * @property {(body: ConfirmRequest, opts?: { onProgress?: (frame: ConfirmProgress) => void, signal?: AbortSignal }) => Promise<ConfirmResult>} confirm
 * @property {(opts?: { onEvent?: (frame: EventFrame) => void, signal?: AbortSignal }) => Promise<void>} events the caller's own conversation changes; resolves when the stream ends
 */

// ---------- the composer's parts ----------

/**
 * One entry of the slash-command completion list.
 * @typedef {object} CommandSuggestion
 * @property {string} key
 * @property {CommandInfo} command
 * @property {string} [value] the value a second-stage entry carries
 * @property {string} insert what accepting it puts in the composer
 * @property {boolean} runnable false opens the value stage, or waits for the person's words, instead of sending
 * @property {string} [hint] what the words after the command are for
 * @property {string} label how the command is typed
 * @property {string} [detail]
 */

/**
 * One row of a line diff; a `skip` row stands for `count` unchanged lines folded away.
 * @typedef {{ type: "same" | "del" | "add" | "skip", text?: string, count?: number, line?: number }} DiffOp
 */

/**
 * What a `BodyEditor` slot component is given.
 * @typedef {object} MemoryBodyEditorProps
 * @property {string} value
 * @property {(text: string) => void} onChange
 * @property {string} [path] names the memory so an editor can keep a model per memory
 * @property {boolean} [readOnly]
 */
