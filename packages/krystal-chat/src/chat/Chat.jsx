import React from "react";
import { createPortal } from "react-dom";
import { Icon } from "@thekrystalship/krystal";
import { Button, IconButton, Pill } from "@thekrystalship/krystal";
import { ConfirmDialog, Notice, toast } from "@thekrystalship/krystal";
import { EmptyState, useFollowTail } from "@thekrystalship/krystal";
import { Spinner } from "@thekrystalship/krystal";
import { Meter, RadioGroup, Toggle } from "@thekrystalship/krystal";
import { createNotificationInbox, createNotificationsClient, createStore, useStore } from "@thekrystalship/krystal";
import { usePortalPopover } from "@thekrystalship/krystal";
import { ChatVoiceBar } from "./ChatVoiceBar.jsx";
import { keepVoiceLines, voiceLine } from "./voiceLines.js";
import { WHO_TALKS, assistantTalks, personTalks, useWhoTalks } from "./whoTalks.js";
import { createSpokenReply, armAudio } from "./spokenReply.js";
import { useReadAloud } from "./readAloud.js";
import { ChatPresence } from "./ChatPresence.jsx";
import { useHandsFree } from "../lib/handsFree.js";
import { useVoiceSession } from "./useVoiceSession.js";
import { useTalkOver } from "./talkOver.js";
import { useAssistantStanding } from "../lib/assistantHealth.js";
import {
  NEW_CHAT_TITLE, conversationTitle,
  conversationsKey, loadConversations, saveConversations, removeStrays,
  uid, reduceTurnFrame, promotePendingCards, isProductResult,
  scaffoldHistory, scaffoldConversation,
  latestUsage, mergeServerConversations, adoptServerConversation,
  settleProposal, settleAsk, settleForm, answersText, groupConversations, branchIndent, branchCut, rewindCut, askedBy, isConnectionNote, markRun, markSilent, markHeld,
} from "./conversation.js";
import { ChatCommand, asTitle } from "./ChatMessageParts.jsx";
import { ChatChange, ChatChangesDock } from "./ChatChanges.jsx";
import { currentTodos } from "./todos.js";
import { holdsAfter, isChange } from "./changes.js";
import { ChatCommandMenu } from "./ChatCommandMenu.jsx";
import { MarkdownTextarea } from "./MarkdownTextarea.jsx";
import { hintFor, resolveCommand, suggestFor } from "./chatCommands.js";
import { ContextRing, contextUsage, costWords, useCompact } from "./ChatContextMeter.jsx";
import { ChatContextView } from "./ChatContextView.jsx";
import { contextSignal } from "./contextView.js";
import { ChatHistory, ConversationStatus } from "./ChatHistory.jsx";
import { DeleteTwice } from "./DeleteTwice.jsx";
import { AssistantMemory } from "../assistant/AssistantMemory.jsx";
import { AssistantKnowledge } from "../assistant/AssistantKnowledge.jsx";
import { AssistantHooks, hooksBack, hooksHead } from "../assistant/AssistantHooks.jsx";
import { AssistantModels } from "../assistant/AssistantModels.jsx";
import { keptDrafts, knowledgeBack } from "./knowledge.js";
import { memoryTitle } from "./memories.js";
import { pastDay, pastDeletedIn } from "./past.js";
import { useChatKnowledge } from "./useChatKnowledge.js";
import { useChatMemory } from "./useChatMemory.js";
import { AssistantProfile } from "../assistant/AssistantProfile.jsx";
import { AssistantSkills, AssistantTools } from "../assistant/AssistantCatalog.jsx";
import { AssistantPermissions } from "../assistant/AssistantPermissions.jsx";
import { AssistantMonitors } from "../assistant/AssistantMonitors.jsx";
import { monitorNotes } from "./monitors.js";
import { useAgentWork } from "./useAgentWork.js";
import { modeOf } from "./settings.js";
import { MenuBack, SettingButton, SettingChoices, SettingFailed, SettingRow, useSetting } from "./ChatSettings.jsx";
import { ChatSignIn } from "./ChatSignIn.jsx";
import { RenameButton, RenameField } from "./RenameField.jsx";
import { inputsListed, isSubagent, reportWaitsFor, subagentAsks, subagentNotes, subagentRuns, subagentStatus } from "./subagents.js";
import { AssistantInbox } from "../assistant/AssistantInbox.jsx";
import { CHAT_PRIVACY_NOTICE, ChatContext, DefaultAboveComposer, DefaultStart, renderSlot } from "./slots.jsx";
import { ChatThread } from "./ChatThread.jsx";
import { ComposerAttachments } from "./ChatAttachments.jsx";
import { ChatImageForm } from "./ChatImageForm.jsx";
import { COURSE_FRAMES, advanceTranscript, jobOfArguments, pendingPicture, picturesIn } from "./pictures.js";
import { sortedPictures, useConversationPictures } from "./usePictures.js";
import { prepareAttachment, textOverLimit } from "./attachments.js";
import { useConversationStream } from "./useConversationStream.js";

// Chat renders a conversation with ONE assistant, over the assistant wire contract. Everything that
// is true of the surface around it rather than of the conversation arrives as a prop, because the
// surfaces that render it differ in exactly those things: one drives a cluster (several assistants,
// a picker, per-host access, a review mode for other people's chats), another is one assistant with
// none of that. Defaults describe the smaller surface, so the smallest passes almost nothing and
// gets a chat.
//
// `assistantHost` is the identity of the assistant being addressed — `{ id, name, title }` — and
// `clientFor(id)` answers its client (`createAssistantClient`, or a site's own with the same
// methods). A client that has `attachmentLimits`, `uploadAttachment` and `attachment` lets a person
// attach files (`+` at the composer's left, paste, drop). A conversation remembers the id it lives on, so one held by another assistant is still
// addressed through its own client. `authed` says the site holds a session that assistant accepts.
//
// What a product shows of its own goes through `profile` and the render slots:
//
//   profile.adaptCard(result)      a tool result → a card for `renderCallCard` and `renderCards`, or null
//   profile.proposalLabel(verb)    what a proposed action is offered as, absent its own sentence
//   profile.proposal(msg)          { meta: { label, icon, tone }, target, targetName, runnable,
//                                    unavailable, title?, body?, sub?, declineLabel? } for a proposed
//                                    action's card and its outcome; `title` names it when label +
//                                    target does not read, `body` draws what it does in the card,
//                                    `sub` replaces the summary line (null for none)
//   profile.verdict(msg, targetName, response)  { ok, headline, lines } for a confirmed action
//   renderEntry(msg, key, api)     a product's own transcript roles; undefined falls through
//   renderCallCard(card, api)      a call's card, in its row of the Activity list; null draws none and the
//                                    row opens to the text the model read
//   renderCards(msg, api)          the cards that stand under an answer
//   turnExtras()                   extra fields the next turn carries (a draft open for review)
//   onVoiceCommand(command)        carries out one of the agent's spoken commands, `{ name, args }`, that a voice session hands
//                                    to the page
//
// `api` is what those renderers may do to the conversation: `run(msg)` confirms a proposal,
// `setMessages(updater)` patches the open transcript, `client()` is the open assistant's client.
//
// How long the activity events stay quiet before the conversation listing is read again.
const HISTORY_REFETCH_DEBOUNCE_MS = 500;

// An assistant's title reads mid-sentence ("hotrod\u2019s assistant", "the cinema\u2019s assistant"), which
// is where most of them appear. This is the same phrase starting one.
const sentence = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// How a sentence names an assistant: its title, else its name, else plainly "the assistant" — a site
// with one assistant may give it no title.
const titleOf = (host) => (host && (host.title || host.name)) || "the assistant";

// The words a failed send is shown in. The assistant's own sentence, when its refusal carries one, is what the person
// reads; the status is worded here only when the response held none (a gateway's error page), and a refusal of the
// person's access, which is theirs to act on, has words of its own.
/**
 * @param {any} e the failure of the call
 * @param {import("./types.js").AssistantHost | undefined} host
 */
function refusalWords(e, host) {
  if (e && e.userMessage) return e.userMessage;
  const name = titleOf(host);
  if (e && e.envCode === "not-entitled") return "Your account doesn\u2019t include " + name + ".";
  if (e && e.envCode === "grant-ended") return "Your sign-in has ended, so " + name + " can\u2019t act for you until you sign in again.";
  if (e && e.code === 503) return sentence(name) + " is currently unavailable.";
  if (e && e.code === 502) return "Couldn\u2019t reach " + name + " \u2014 try again, or check that it is running.";
  if (e && e.code === 404) return sentence(name) + " isn\u2019t answering right now.";
  return sentence(name) + " didn\u2019t respond.";
}

// A proposed action this surface knows nothing about: named by its verb, aimed at its subject, and
// redeemable — the assistant that proposed it is the one that performs it.
/**
 * @type {import("./types.js").Profile}
 */
const DEFAULT_PROFILE = {
  adaptCard: () => null,
  proposalLabel: (verb) => (verb || "Run").replace(/_/g, " "),
  proposal: (msg) => ({
    meta: { label: (msg.verb || "Run").replace(/_/g, " "), icon: "zap", tone: "info" },
    target: msg.target || msg.subject || msg.subjectId || "",
    targetName: msg.target || msg.subject || msg.subjectId || "",
    runnable: true,
  }),
  // The assistant's own sentence, and `success` for which way it went.
  verdict: (msg, targetName, resp) => (resp && resp.success
    ? { ok: true, headline: resp.text || "Done.", lines: [] }
    : { ok: false, headline: (resp && resp.text) || "That didn’t work.", lines: [] }),
};

// What each of a conversation's switches means in the state it stands at: the composer's tooltip on
// that switch, and what the transcript says when it moves.
/**
 * @type {import("./types.js").ToggleCopy}
 */
const DEFAULT_TOGGLE_COPY = {
  thinking: {
    on:  "Thinking on — replies may take a little longer but tend to be more thorough and accurate.",
    off: "Thinking off — the assistant answers directly, for quicker replies.",
  },
};

// Greetings for the empty-chat screen. One is drawn at random per conversation so opening a new chat
// feels like being greeted rather than reading a label. Free of product names — the header and the
// composer placeholder already say WHICH assistant is answering.
/**
 * @type {string[]}
 */
const CHAT_GREETINGS = [
  "Hello, what can I do for you?",
  "Hi there — what can I help with?",
  "What can I do for you today?",
  "Hey — what are we working on?",
  "Ready when you are. What do you need?",
  "Hi! What would you like to do?",
  "Good to see you. What can I help with?",
  "What's on your mind?",
];

function pickGreeting() {
  return CHAT_GREETINGS[Math.floor(Math.random() * CHAT_GREETINGS.length)];
}


// A popover the chat's chrome opens from one of its buttons: placed against that button, closed by a
// click outside or Escape, which hands focus back to the button. `align="start"` lines its left edge
// up with the button's — for a button at the start of a row, whose menu would otherwise hang off to
// the side away from what it belongs to.
/**
 * @param {object} props
 * @param {boolean} props.open
 * @param {(open: boolean) => void} props.setOpen
 * @param {import("react").RefObject<HTMLElement>} props.anchorRef the button the menu opens from
 * @param {string} [props.role]
 * @param {string} props.label
 * @param {"start"} [props.align] lines the menu's left edge up with the button's
 * @param {string} [props.className]
 * @param {import("react").ReactNode} [props.children]
 */
function ChatMenu({ open, setOpen, anchorRef, role = "menu", label, align, className = "", children }) {
  const { pos, menuRef } = usePortalPopover(open, setOpen, anchorRef,
    align === "start" ? { placement: "bottom-start" } : undefined);
  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      if (anchorRef.current) anchorRef.current.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen, anchorRef]);
  if (!open || !pos) return null;
  return createPortal(
    <div className={"k-chat-menu" + (className ? " " + className : "")} role={role} aria-label={label}
      ref={menuRef} style={pos}>
      {children}
    </div>,
    document.body);
}

// The assistant's notifications, kept fresh for as long as the chat stands: a hook that tolerates
// having no inbox (a client without the routes), which `inbox.useInbox` could not.
const NO_INBOX = createStore({ unread: 0, items: null, more: false, kinds: [], error: null });
// The pages a site's frame lists when it lists none, one array for every render.
/** @type {import("./types.js").ChatPage[]} */
const NO_PAGES = [];
// Each page as it stands when it is opened, by the name a site calls it.
/** @type {Record<import("./types.js").ChatPage, any>} */
const PAGES = {
  memory: { view: "memory", editing: null },
  about: { view: "about" },
  monitors: { view: "monitors" },
  notifications: { view: "notifications", settings: false },
  skills: { view: "skills" },
  tools: { view: "tools" },
  permissions: { view: "permissions" },
};
// The transcript of no conversation, one array for every render.
const NO_MESSAGES = [];

// Where Back leads from a page of the knowledge: one step up, or out of it from the first page.
function backFromKnowledge(panel) {
  const back = knowledgeBack({ agent: panel.agent, know: panel.know });
  return back ? { view: "knowledge", agent: back.agent, know: back.know } : null;
}
function useWatchedInbox(inbox) {
  React.useEffect(() => (inbox ? inbox.watch() : undefined), [inbox]);
  return useStore(inbox ? inbox.store : NO_INBOX);
}

// The header's menu: what the assistant remembers, what the person set about themselves, what it knows how to do, what it can use, what it has
// told the person, the host's models and the agent's knowledge for the people who run the host (with how many are unread, and a dot on the button while any are), and deleting the
// open conversation. Deleting asks twice: the second press is on the same row, which now says what it is
// about to do. Each entry is drawn only when there is something for it to do.
function ChatOptions({ onMemory, onAbout, onSkills, onTools, onPermissions, onMonitors, onNotifications, unread = 0, onModels, onKnowledge, onHooks, brokenHooks = 0, onDelete }) {
  const [open, setOpen] = React.useState(false);
  const [armed, setArmed] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => { if (!open) setArmed(false); }, [open]);
  if (!onMemory && !onAbout && !onSkills && !onTools && !onPermissions && !onMonitors && !onNotifications && !onModels && !onKnowledge && !onHooks && !onDelete) return null;
  return (
    <>
      <span className="k-chat-options">
        <IconButton ref={ref} icon="ellipsis" label={"Options" + (unread > 0 ? ", " + unread + " unread" : "") + (brokenHooks > 0 ? ", " + brokenHooks + (brokenHooks === 1 ? " hook" : " hooks") + " broke" : "")} variant="ghost" size="sm"
          aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} />
        {(unread > 0 || brokenHooks > 0) && <span className={"k-chat-options__dot" + (brokenHooks > 0 ? " k-chat-options__dot--broke" : "")} aria-hidden="true" />}
      </span>
      <ChatMenu open={open} setOpen={setOpen} anchorRef={ref} label="Options">
        {onMemory && (
          <Button variant="ghost" size="sm" wide icon="brain" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onMemory(); }}>
            Memory
          </Button>
        )}
        {onAbout && (
          <Button variant="ghost" size="sm" wide icon="user" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onAbout(); }}>
            About you
          </Button>
        )}
        {onSkills && (
          <Button variant="ghost" size="sm" wide icon="sparkles" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onSkills(); }}>
            Skills
          </Button>
        )}
        {onTools && (
          <Button variant="ghost" size="sm" wide icon="wrench" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onTools(); }}>
            Tools
          </Button>
        )}
        {onPermissions && (
          <Button variant="ghost" size="sm" wide icon="shield-check" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onPermissions(); }}>
            Permissions
          </Button>
        )}
        {onMonitors && (
          <Button variant="ghost" size="sm" wide icon="eye" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onMonitors(); }}>
            Monitors
          </Button>
        )}
        {onNotifications && (
          <Button variant="ghost" size="sm" wide icon="bell" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onNotifications(); }}>
            Notifications
            {unread > 0 && <span className="k-chat-menu__count">{unread}</span>}
          </Button>
        )}
        {/* The host's models and the agent's knowledge come last, after a divider: they are about the host rather than the person. */}
        {(onMemory || onAbout || onSkills || onTools || onPermissions || onMonitors || onNotifications) && (onModels || onKnowledge || onHooks) && <div className="k-chat-menu__sep" role="separator" />}
        {onModels && (
          <Button variant="ghost" size="sm" wide icon="cpu" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onModels(); }}>
            Models
            <Pill size="sm" className="k-chat-menu__tag">Operators</Pill>
          </Button>
        )}
        {onKnowledge && (
          <Button variant="ghost" size="sm" wide icon="book-open" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onKnowledge(); }}>
            Knowledge
            <Pill size="sm" className="k-chat-menu__tag">Operators</Pill>
          </Button>
        )}
        {onHooks && (
          <Button variant="ghost" size="sm" wide icon="code" role="menuitem" className="k-chat-menu__item"
            onClick={() => { setOpen(false); onHooks(); }}>
            Hooks
            <Pill size="sm" tone={brokenHooks > 0 ? "danger" : "neutral"} className="k-chat-menu__tag">{brokenHooks > 0 ? brokenHooks + " broke" : "Operators"}</Pill>
          </Button>
        )}
        {(onMemory || onAbout || onSkills || onTools || onPermissions || onMonitors || onNotifications || onModels || onKnowledge || onHooks) && onDelete && <div className="k-chat-menu__sep" role="separator" />}
        {onDelete && (
          <Button variant={armed ? "danger" : "ghost"} size="sm" wide icon="trash-2" role="menuitem"
            className="k-chat-menu__item k-chat-menu__item--danger"
            onClick={() => { if (!armed) { setArmed(true); return; } setOpen(false); onDelete(); }}>
            {armed ? "Delete for good" : "Delete conversation"}
          </Button>
        )}
      </ChatMenu>
    </>
  );
}

// The page of Chat options that shows the context's figures.
const CONTEXT_PAGE = "/context";
const NEVER = () => () => {};
const NOTHING = () => null;

// How full the context window is and what the conversation cost, as the agent said them.
function ContextFigures({ usage, cost }) {
  return (
    <div className="k-chat-menu__figures">
      {usage && (
        <>
          <p className="k-chat-menu__share"><b>{usage.pct + "%"}</b> of the context window used</p>
          <Meter segments={[{ value: usage.pct, tone: usage.warn ? "warn" : "accent" }]} label="Context window used" valueText={usage.pct + "%"} />
          <div className="k-chat-menu__figure"><span>Used</span><span>{usage.used.toLocaleString()}</span></div>
          <div className="k-chat-menu__figure"><span>Window</span><span>{usage.win.toLocaleString()}</span></div>
        </>
      )}
      {cost && <div className="k-chat-menu__figure"><span>Cost of this conversation</span><span>{cost}</span></div>}
    </div>
  );
}

const STANDING_TONE = { none: "muted", checking: "muted", connected: "online", unavailable: "danger" };
const STANDING_LABEL = { none: "No assistant", checking: "Connecting", connected: "Connected", unavailable: "Unavailable" };

/**
 * The header badge and the usable gate of a measured standing; `connected` is the only one a turn can be
 * sent in.
 * @param {"none" | "checking" | "connected" | "unavailable"} standing
 * @param {import("./types.js").ConnectionLabels} [labels]
 */
function connectionOf(standing, labels) {
  return {
    tone: STANDING_TONE[standing],
    label: (labels && labels[standing]) || STANDING_LABEL[standing],
    usable: standing === "connected",
  };
}

/**
 * A conversation with one assistant over the assistant wire contract. What is true of the surface
 * around it rather than of the conversation arrives as a prop; the defaults describe the smallest
 * surface, which passes almost nothing.
 * @param {object} props
 * @param {any} [props.user] the signed-in person, handed on to the renderers of the thread
 * @param {boolean} [props.docked] drawn in the dock's window
 * @param {{ text: string }} [props.handoff] words to send at once as the first message of a new conversation, once the assistant answers (`AssistantSurface` hands one over from `askAssistant`); the open conversation is set aside for a new one when it has anything in it
 * @param {(handoff: any) => void} [props.onHandoff] Called with the `handoff` when the chat takes it, so nothing sends it twice.
 * @param {{ prompt?: string, nonce?: number | string }} [props.seed] words put in the composer once per `nonce`
 * @param {{ conversationId?: string, memoryKey?: string, nonce: number | string } | null} [props.focus] a conversation, or a memory entry on the Memory page, to open once per `nonce` (`AssistantSurface` hands one over from an address naming it)
 * @param {() => void} [props.onClose] Called by a docked chat's hide button; absent, a docked chat has none.
 * @param {import("./types.js").AssistantHost} [props.assistantHost] the assistant addressed
 * @param {import("./types.js").AssistantHost[]} [props.assistantHosts] every assistant a picker offers
 * @param {(id: string, opts?: { chosen?: boolean }) => void} [props.onSelectAssistantHost] Called with the id of the assistant the person picked, `{ chosen: true }` for a pick and without it when the chat re-points itself at a stored choice.
 * @param {boolean} [props.showPin] Draws the pin button in a docked chat's header.
 * @param {boolean} [props.pinned] Whether the dock is pinned, pushing the page aside rather than floating over it.
 * @param {boolean} [props.pinDisabled] Disables the pin button when the page has no room to be pushed aside.
 * @param {() => void} [props.onTogglePin] Called by the pin button.
 * @param {import("./types.js").Review} [props.review] a conversation of another person under review: read-only, replaces the whole surface
 * @param {() => void} [props.onExitReview] Called by the buttons that leave a transcript under review.
 * @param {(hostId: string) => import("./types.js").AssistantClient} props.clientFor the client of the assistant with that id (`createAssistantClient`, or a site's own with the same methods)
 * @param {boolean} [props.authed] the site holds a session the assistant accepts
 * @param {() => void} [props.onSignIn] takes the person through the site's own sign-in again. The chat offers it where the assistant says the person's grant has ended: on a failed answer or ask. Without it those only say so.
 * @param {import("./types.js").ConnectionLabels} [props.connectionLabels] the words of the header badge in each standing the chat measures (`/health` of the assistant addressed); the standing itself is never a site's to say
 * @param {((hostId: string, conversationId: string) => Promise<{ entries: import("./types.js").HistoryEntry[] }>) | null} [props.loadTranscript] reads a conversation under review
 * @param {((hostId: string, conversationId: string, attachment: import("./types.js").AttachmentInfo) => Promise<Blob>) | null} [props.loadReviewAttachment] Reads an attachment of a transcript under review as a Blob, given the host id, the conversation id and the attachment.
 * @param {((hostId: string, conversationId: string, image: import("./types.js").ImageInfo) => Promise<Blob>) | null} [props.loadReviewPicture] Reads a picture of a transcript under review as a Blob, given the host id, the conversation id and the picture; without it the pictures of a reviewed transcript are drawn as their jobs.
 * @param {import("react").ComponentType<import("./types.js").HostPickerProps> | null} [props.HostPicker] a picker among several assistants, in the header
 * @param {import("./types.js").ChatSlots} [props.slots] a site's blocks in the chat's frame
 * @param {string} [props.pageClass] an extra class on the page root
 * @param {boolean} [props.framed] the chat fills a content area inside a shell, edge to edge, sized by that area
 * @param {"page" | "panel"} [props.layout] a panel beside or over a page, or the whole page a phone shows
 * @param {(() => void) | null} [props.onOpenSettings] the way to the surface's own settings, when the chat is the app
 * @param {HTMLElement | null} [props.railTarget] the element the conversation list is drawn into, for a site whose frame has a sidebar
 * @param {HTMLElement | null} [props.listTarget] a page of the site's own that shows the same list full width
 * @param {(() => void) | null} [props.onShowConversation] the person opened a conversation while the site shows something else
 * @param {boolean} [props.conversationShown] whether the chat is what is on screen
 * @param {boolean} [props.talkOnOpen] opens the session where both talk by itself, once, as the assistant answers: for a window the person opened in order to talk, whose browser lets a page play and listen with no press. Where the browser refuses, Talk stands in the composer.
 * @param {string} [props.assistantName] What the thread calls the assistant on its turns.
 * @param {import("./types.js").Profile} [props.profile] what a product shows of its own: cards, and how a proposed action reads
 * @param {import("./types.js").ToggleCopy} [props.toggleCopy] what each switch means in the state it stands at
 * @param {import("./types.js").Suggestion[]} [props.suggestions] the empty screen's opening suggestions
 * @param {string} [props.noAssistant] what the empty screen says when there is no assistant to talk to
 * @param {string} [props.awayNotice] what the composer says while the assistant does not answer, for a site that knows why: that the person is offline
 * @param {string} [props.privacyNotice] what stands under the empty composer: how long what a person says is kept, and who may read it. The default is true of an assistant whose operators review conversations, and a site whose do not says its own
 * @param {import("./types.js").ChatPage | null} [props.page] one of the chat's own pages, shown in the conversation's place because the site's frame opened it. It has no Back, since the frame is the way out; what is opened inside it has. Null shows the conversation
 * @param {import("./types.js").ChatPage[]} [props.framePages] the pages the site's frame lists, which the chat's own menu then leaves out
 * @param {(waiting: import("./types.js").ChatWaiting) => void} [props.onWaiting] Called when what waits on the person changes: the conversations that ask them something, those with an answer they have not seen, and the unread notifications, for a mark in the site's own frame. The conversation on screen is not counted.
 * @param {(msg: import("./types.js").Message, key: number, api: import("./types.js").ChatApi) => import("react").ReactNode | undefined} [props.renderEntry] a product's own transcript roles; `undefined` falls through
 * @param {(card: any, api: import("./types.js").ChatApi) => import("react").ReactNode} [props.renderCallCard] a call's card, given what `profile.adaptCard` made of its result, drawn in the call's row of the Activity list; null draws none
 * @param {(msg: import("./types.js").Message, api: import("./types.js").ChatApi) => import("react").ReactNode} [props.renderCards] the cards that stand under an answer
 * @param {() => Record<string, any> | null} [props.turnExtras] extra fields the next turn carries (a draft open for review)
 * @param {(command: { name: string, args: Record<string, any> }) => void} [props.onVoiceCommand] carries out one of the agent's own spoken commands, which a voice session hands to the page (a cooking page's next step, a timer)
 * @param {import("react").ComponentType<import("./types.js").MemoryBodyEditorProps>} [props.MemoryBodyEditor] A component that edits a memory's notes in place of the plain textarea, given `MemoryBodyEditorProps`.
 * @param {(conversation: import("./types.js").Conversation) => boolean} [props.branchable] Whether a conversation's messages have their row of actions (Fork, Edit, Retry, Copy); every conversation has them, and a site excludes the ones keyed to a room. Fork also needs a client that can fork (`branchConversation`).
 */
function Chat({
  user, docked, seed, handoff, onHandoff, onClose, focus = null,
  assistantHost, assistantHosts = [], onSelectAssistantHost,
  showPin, pinned, pinDisabled, onTogglePin, review, onExitReview,
  // ---- the assistant ----
  clientFor, authed = false, onSignIn,
  // ---- the environment ----
  // The header badge and the usable gate are the chat's own measurement of the assistant addressed
  // (its `/health`); a site words the badge with `connectionLabels`.
  connectionLabels,
  // Review of someone else's conversation: `loadTranscript(hostId, conversationId)` reads it, and
  // `loadReviewAttachment(hostId, conversationId, attachment)` (a Promise of a Blob) one of its
  // attachments, the conversation named as the site's review listing names it. Absent ⇒ the surface
  // has no review mode, and a reviewed transcript without the second shows each attachment's name.
  loadTranscript = null, loadReviewAttachment = null, loadReviewPicture = null,
  // A picker among several assistants, in the header.
  HostPicker = null,
  // A site's blocks in the chat's frame, by place: `start`, `aboveComposer`, `headerActions` and
  // `history` (slots.jsx says what each is and what the handle every block is given offers). A place
  // left empty draws the chat's own blocks there.
  slots = {},
  // An extra class on the page root, for a surface that lays the chat out differently — a chat that
  // owns the whole viewport, or one in a content area inside a shell.
  pageClass = "",
  // The chat is a page inside an AppShell: it fills the main column and the column does not scroll.
  framed = false,
  // Where the chat stands. `"panel"` is a panel beside or over a page: its own surface, framed, with
  // the dock's window buttons. `"page"` is the chat as the whole page a phone shows: it stands on the
  // page's own background with no frame, leaves through the site's tab bar rather than a close button,
  // offers its suggestions as a row over the composer, keeps its conversations in a sheet, and gives
  // the tab bar's room to the keyboard while the person types.
  layout = "panel",
  // The way to this surface's own settings, when the chat IS the app and so carries the only route
  // to it.
  onOpenSettings = null,
  // A site whose frame has a sidebar keeps the conversation list there instead of beside the chat:
  // `railTarget` is the element it is drawn into, and the chat takes the whole width. The list
  // stays the chat's — a site that shows something other than the chat while the list is in view
  // learns through `onShowConversation` that the person opened one, and says through
  // `conversationShown` whether the chat is what is on screen, so the sidebar lights the open one only then.
  // `listTarget` is a page of the site's own that shows the same list full width — a phone's tab of
  // conversations. A chat whose list a site draws elsewhere carries no history popover in its header.
  railTarget = null, listTarget = null, onShowConversation = null, conversationShown = true,
  // The window was opened in order to talk: the session opens by itself.
  talkOnOpen = false,
  // ---- what the product says and draws ----
  assistantName = "Assistant",
  profile = DEFAULT_PROFILE,
  toggleCopy = DEFAULT_TOGGLE_COPY,
  // The empty screen's opening suggestions.
  suggestions = [],
  // What the empty screen says when there is no assistant to talk to.
  noAssistant = "No assistant is available right now.",
  // Why nothing can be sent, and who may read what is said, in the site's words.
  awayNotice = "The assistant isn\u2019t answering right now",
  privacyNotice = CHAT_PRIVACY_NOTICE,
  // The pages of the chat's own that the site's frame opens and lists, and what waits on the person, told to that frame.
  page = null, framePages = NO_PAGES, onWaiting,
  renderEntry, renderCallCard, renderCards, turnExtras, onVoiceCommand,
  // What the assistant remembers is opened from the header's menu, in the place of the conversation.
  // A site may give the editor its own component for a memory's notes, and its own example of a name.
  MemoryBodyEditor,
  // `branchable` narrows the row of actions under the messages to the conversations they belong in.
  branchable,
}) {
  const asPage = layout === "page";
  const hostClient = React.useMemo(() => {
    if (!assistantHost) return null;
    try { return clientFor(assistantHost.id); } catch { return null; }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the assistant's id; clientFor is the surface's fixed capability
  }, [assistantHost && assistantHost.id]);
  const standing = useAssistantStanding(hostClient);
  // An agent that wants the person signed in says so, and in which ways, in place of the conversation.
  const signIn = hostClient && hostClient.signIn && typeof hostClient.signIn.asked === "function" ? hostClient.signIn : null;
  const signInAsk = React.useSyncExternalStore(signIn ? signIn.subscribe : NEVER, signIn ? signIn.asked : NOTHING);
  const conn = React.useMemo(() => connectionOf(standing, connectionLabels), [standing, connectionLabels]);
  const assistantUsable = conn.usable;

  // The assistant accepts the session this surface already holds, so there is nothing to sign in to
  // here. A session that is not live is the site's own gate's business.
  const assistantAuthed = !!assistantHost && !!authed;

  // This browser keeps a copy of the conversations under the signed-in person and the assistant, and
  // nothing when either is unknown. Another person, or another assistant, is another copy.
  const storageKey = conversationsKey(user && user.userId, assistantHost && assistantHost.id);
  React.useEffect(() => { removeStrays(); }, []);
  const [convos, setConvos]     = React.useState(() => loadConversations(storageKey));
  const convosRef = React.useRef(convos);
  convosRef.current = convos;
  const [activeId, setActiveId] = React.useState(() => loadConversations(storageKey)[0]?.id || null);
  const [heldKey, setHeldKey]   = React.useState(storageKey);
  if (heldKey !== storageKey) {
    const loaded = loadConversations(storageKey);
    setHeldKey(storageKey);
    setConvos(loaded);
    // A conversation the site asked to open before the chat knew the person is still the one to open.
    if (heldKey !== null || !focus || !focus.conversationId || activeId !== focus.conversationId) setActiveId(loaded[0]?.id || null);
  }
  const [input, setInput]       = React.useState("");
  const [busy, setBusy]         = React.useState(false);
  // A page's header draws its rule only once the thread has scrolled under it.
  const [lifted, setLifted]     = React.useState(false);
  // Whether the person is writing, on a page: the site's tab bar gives its room to the keyboard then
  // (`body.k-chat-typing`, tabbar.css). A site hides its own bottom furniture while it is set with
  // `body[data-chat-typing]`.
  const [typing, setTyping]     = React.useState(false);
  const pressingRef = React.useRef(false);
  const typingRef = React.useRef(false);
  typingRef.current = typing;
  React.useEffect(() => {
    if (!asPage) return undefined;
    const down = () => { pressingRef.current = true; };
    const up = () => { pressingRef.current = false; };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [asPage]);
  React.useEffect(() => {
    if (!asPage || !typing) return undefined;
    document.body.classList.add("k-chat-typing");
    document.body.dataset.chatTyping = "";
    return () => {
      document.body.classList.remove("k-chat-typing");
      delete document.body.dataset.chatTyping;
    };
  }, [asPage, typing]);
  // A page lays the keyboard over itself rather than letting it resize the viewport, so the page
  // decides what moves: the composer rises by the keyboard's height (`env(keyboard-inset-height)`,
  // tabbar.css) and nothing else on the site changes for a keyboard while the chat is not open.
  React.useEffect(() => {
    const keyboard = typeof navigator !== "undefined" ? /** @type {any} */ (navigator).virtualKeyboard : null;
    if (!asPage || !keyboard) return undefined;
    const before = keyboard.overlaysContent;
    keyboard.overlaysContent = true;
    return () => { keyboard.overlaysContent = before; };
  }, [asPage]);


  // Thinking is the CONVERSATION's, held by the assistant and read by the turn, so this is a mirror of
  // what the assistant last told us, never the value the turn runs on.
  const active = convos.find(c => c.id === activeId) || null;
  const thinkOn = !!(active && active.think);
  // Whether the open conversation's transcript is known to be behind — set when the assistant says its log
  // grew somewhere else. Read as a scalar so the detail effect can depend on it without depending on
  // the whole conversation list.
  const activeStale = !!(active && active.stale);
  // Whether the list holds the open conversation: one opened by its id may be in no list this browser has read yet, and
  // is read when it is.
  const activeListed = !!active;

  // Reflect what the assistant answered, and say so in the transcript. The assistant's `state` is what lands —
  // a toggle asked for is not a toggle granted, and showing the asked-for value would report a
  // change that may not have happened.
  const applySwitch = React.useCallback((convId, toggle, on) => {
    const label = toggleCopy[toggle][on ? "on" : "off"];
    setConvos(prev => prev.map(c => c.id !== convId ? c : {
      ...c,
      think: on,
      messages: c.messages.length > 0
        ? [...c.messages, { role: "toggle", toggle, on, label, at: Date.now() }]
        : c.messages,
    }));
  }, [toggleCopy]);

  // What this person may type at THIS assistant, in its own words. Already filtered to what they hold,
  // so nothing here is a policy decision made in the browser — a command they cannot run never
  // arrives, and there is no disabled row to explain. An unreachable or unauthenticated assistant
  // leaves the catalog empty, which turns the whole surface off rather than offering something that
  // would fail: a slash then just starts a message.
  const [commandCatalog, setCommandCatalog] = React.useState([]);
  const [commandsAsked, setCommandsAsked] = React.useState(0);
  React.useEffect(() => {
    if (!assistantHost || !assistantUsable || !assistantAuthed) { setCommandCatalog([]); return; }
    let live = true;
    clientFor(assistantHost.id).commands()
      .then((list) => { if (live) setCommandCatalog(Array.isArray(list) ? list : []); })
      .catch(() => { if (live) setCommandCatalog([]); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, assistantUsable, assistantAuthed, commandsAsked]);

  const scrollRef = React.useRef(null);
  const abortRef  = React.useRef(null);
  // Resolvers of whoever waits for this surface's own turn request to end (a branch that stops it first).
  const turnSettledRef = React.useRef(/** @type {(() => void)[]} */ ([]));
  // Read where a callback defined above `loadTurns` needs it, without rebuilding that callback.
  const loadTurnsRef = React.useRef(() => {});
  // What re-reads everything a missed event could have changed; set where its readers are defined.
  const resyncRef = React.useRef(() => {});

  // Who talks: the one choice that sets whether answers are read aloud and whether the person talks in a voice session.
  const [who, setWho] = useWhoTalks(user && user.userId);
  // Turns typed here ask for a voice when the assistant is to talk.
  const speak = assistantTalks(who);
  // The browser refused to play audio at all. Shown on the choices that need it.
  const [speakBlocked, setSpeakBlocked] = React.useState(false);
  // What the assistant's speech engine can do — `{ hear, speak }`, or null until asked. `hear` is what
  // offers a voice session, so it is read before the microphone is offered. An assistant that cannot be asked
  // reads as neither.
  const [hostSpeech, setHostSpeech] = React.useState(null);
  React.useEffect(() => {
    if (!assistantHost || !assistantUsable || !assistantAuthed) { setHostSpeech(null); return; }
    let live = true;
    clientFor(assistantHost.id).speech()
      .then((s) => { if (live) setHostSpeech(s && typeof s === "object" ? s : null); })
      .catch(() => { if (live) setHostSpeech(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);
  // Whether an answer is still being read aloud, after its turn may already have ended.
  const [saying, setSaying] = React.useState(false);
  // Reading one finished answer aloud from its row. Offered where the assistant can speak, one answer at a time.
  const canReadAloud = !!(hostSpeech && hostSpeech.speak);
  const readAloud = useReadAloud({ client: canReadAloud ? hostClient : null, scope: activeId });
  // What a message may carry, as this assistant says (`wire-contract.md` §2.2), or null: nothing to
  // attach, and no `+`. A client without the attachment calls, or an assistant that cannot be asked,
  // offers none.
  const [attachLimits, setAttachLimits] = React.useState(null);
  React.useEffect(() => {
    const client = assistantHost && assistantUsable && assistantAuthed ? clientFor(assistantHost.id) : null;
    if (!client || typeof client.attachmentLimits !== "function" || typeof client.uploadAttachment !== "function") {
      setAttachLimits(null);
      return undefined;
    }
    let live = true;
    client.attachmentLimits()
      .then((l) => { if (live) setAttachLimits(l && typeof l === "object" ? l : null); })
      .catch(() => { if (live) setAttachLimits(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);

  // ===== Pictures =====
  // What the assistant says a picture job may be, or null when this person is not offered the form: a
  // client without the picture calls, a person the product does not let draw (refused 403) and an
  // assistant that cannot be asked offer none. `available: false` is a host with no daemon answering now:
  // the entry stays in the menu, disabled.
  const [imagePresets, setImagePresets] = React.useState(null);
  const refreshImagePresets = React.useCallback(() => {
    const client = hostClient;
    if (!client || !assistantUsable || !assistantAuthed || typeof client.imagePresets !== "function") { setImagePresets(null); return; }
    client.imagePresets().then(
      (p) => setImagePresets(p && typeof p === "object" && Array.isArray(p.presets) ? p : null),
      () => setImagePresets(null));
  }, [hostClient, assistantUsable, assistantAuthed]);
  React.useEffect(() => { refreshImagePresets(); }, [refreshImagePresets]);
  // The pictures the open conversation holds: whether a drawn one is still there, and whether it was kept.
  const pics = useConversationPictures({
    client: hostClient, conversationId: activeId, enabled: !!(assistantHost && assistantUsable && assistantAuthed),
  });
  const picsRef = React.useRef(pics);
  picsRef.current = pics;
  const [imageForm, setImageForm] = React.useState({ open: false, job: null, prompt: "", nonce: 0 });
  const closeImageForm = () => setImageForm(f => ({ ...f, open: false }));
  const loadPicture = React.useMemo(() => {
    if (!hostClient || typeof hostClient.image !== "function") return undefined;
    return (image) => hostClient.image(image.conversationId, image.id);
  }, [hostClient]);

  // The files waiting in the composer, each prepared (a picture shrunk, a text file read) and then
  // uploaded as soon as it is attached, so sending waits on nothing: `{ key, kind, name, previewUrl,
  // status, progress, info, tokens, error }`. An upload belongs to the person until a turn names it.
  const [attached, setAttached] = React.useState([]);
  const attachedRef = React.useRef(attached);
  React.useEffect(() => { attachedRef.current = attached; }, [attached]);
  const fileInputRef = React.useRef(null);
  const attachRef = React.useRef(null);
  const [attachOpen, setAttachOpen] = React.useState(false);
  const plusLabel = attachLimits && imagePresets ? "Attach a file or generate an image"
    : attachLimits ? "Attach a file" : "Generate an image";
  const [dragging, setDragging] = React.useState(false);

  const patchAttached = (key, patch) =>
    setAttached(prev => prev.map(a => (a.key === key ? { ...a, ...patch } : a)));

  const addFiles = (list) => {
    const limits = attachLimits;
    const files = Array.from(list || []);
    if (!limits || !assistantHost || files.length === 0) return;
    const client = clientFor(assistantHost.id);
    let pictures = attachedRef.current.filter(a => a.kind === "image" && a.status !== "error").length;
    for (const file of files) {
      const key = uid();
      const ctrl = new AbortController();
      const looksLikePicture = (file.type || "").startsWith("image/");
      const item = { key, name: file.name || "file", kind: looksLikePicture ? "image" : "text", status: "preparing", progress: 0, ctrl };
      if (looksLikePicture && limits.images && limits.maxImages && pictures >= limits.maxImages) {
        setAttached(prev => [...prev, { ...item, status: "error",
          error: "A message may carry up to " + limits.maxImages + " pictures." }]);
        continue;
      }
      if (looksLikePicture) pictures++;
      setAttached(prev => [...prev, item]);
      (async () => {
        const prepared = await prepareAttachment(file, limits);
        if (ctrl.signal.aborted) return;
        if (prepared.error) { patchAttached(key, { status: "error", error: prepared.error }); return; }
        const previewUrl = prepared.kind === "image" ? URL.createObjectURL(prepared.blob) : null;
        patchAttached(key, { kind: prepared.kind, name: prepared.name, previewUrl, tokens: prepared.tokens, status: "uploading" });
        try {
          const info = await client.uploadAttachment(prepared.blob, prepared.name, {
            signal: ctrl.signal,
            onProgress: (sent, total) => patchAttached(key, { progress: total ? sent / total : 0 }),
          });
          patchAttached(key, { status: "ready", progress: 1, info });
        } catch (e) {
          if (e && e.name === "AbortError") return;
          patchAttached(key, { status: "error", error: (e && e.userMessage) || "The file couldn\u2019t be uploaded." });
        }
      })();
    }
  };

  // The file picker. Where the browser has the File System Access picker and the chat is not in another
  // origin's frame (which may not show one), that picker: Chrome on Android opens it as the phone's file
  // browser, where an `<input type=file>` opens a chooser of the camera and the photo picker alone,
  // whatever its `accept`. Everywhere else, the file input.
  const pickFiles = async () => {
    let topLevel = false;
    try { topLevel = window.self === window.top; } catch { topLevel = false; }
    if (!topLevel || typeof /** @type {any} */ (window).showOpenFilePicker !== "function") {
      if (fileInputRef.current) fileInputRef.current.click();
      return;
    }
    try {
      const handles = await /** @type {any} */ (window).showOpenFilePicker({ multiple: true });
      addFiles(await Promise.all(handles.map(h => h.getFile())));
    } catch (e) {
      if (e && e.name === "AbortError") return;
      if (fileInputRef.current) fileInputRef.current.click();
    }
  };

  const removeAttached = (key) => {
    const item = attachedRef.current.find(a => a.key === key);
    if (item) {
      item.ctrl.abort();
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    setAttached(prev => prev.filter(a => a.key !== key));
  };

  const readyAttached = attached.filter(a => a.status === "ready");
  const attachingNow = attached.some(a => a.status === "preparing" || a.status === "uploading");
  const attachTooLong = textOverLimit(readyAttached, attachLimits);
  // Something to send: words, or a file ready and nothing still on its way.
  const canSend = (!!input.trim() || readyAttached.length > 0) && !attachingNow && !attachTooLong;

  const onComposerPaste = (e) => {
    const files = e.clipboardData && e.clipboardData.files;
    if (!attachLimits || !files || files.length === 0) return;
    e.preventDefault();
    addFiles(files);
  };
  const dragHasFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  const onComposerDragOver = (e) => {
    if (!attachLimits || !dragHasFiles(e)) return;
    e.preventDefault();
    if (!dragging) setDragging(true);
  };
  const onComposerDrop = (e) => {
    if (!attachLimits || !dragHasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  // The player for the turn now running. One at a time — a new turn stops the last one's audio, which
  // is what makes the stop button silence it as well.
  const spokenRef = React.useRef(null);
  const speakRef = React.useRef(false);
  React.useEffect(() => { speakRef.current = speak; }, [speak]);
  // Whether the in-flight turn's POST was let go because this surface came back from being frozen,
  // as opposed to the person pressing Stop. The two look identical to the fetch (both are an
  // AbortError) and mean opposite things in the transcript: one is "you stopped it", the other is
  // "I lost sight of it and am about to re-read what actually happened".
  const resumedRef = React.useRef(false);
  const taRef     = React.useRef(null);
  const follow = useFollowTail(scrollRef, { deps: [active?.messages, busy] });

  React.useEffect(() => { saveConversations(storageKey, convos); }, [storageKey, convos]);

  const [histLoading, setHistLoading] = React.useState(false);
  const histReqRef = React.useRef(0);
  const loadServerHistory = React.useCallback(() => {
    if (!assistantHost || !assistantUsable || !assistantAuthed) return;
    const reqId = ++histReqRef.current;
    setHistLoading(true);
    clientFor(assistantHost.id).conversations().then(
      (list) => {
        if (histReqRef.current !== reqId) return;
        // A turn that started and ended while this surface heard nothing (a tab asleep, a stream down) announced itself
        // to nobody here: the listing's turn count is what says another conversation has an answer waiting.
        const grown = (Array.isArray(list) ? list : []).filter(s => s && s.id !== activeIdRef.current
          && convosRef.current.some(c => c.id === s.id && typeof c.turns === "number" && typeof s.turnCount === "number" && s.turnCount > c.turns));
        if (grown.length) setUnread(prev => ({ ...prev, ...Object.fromEntries(grown.map(s => [s.id, true])) }));
        setConvos(prev => mergeServerConversations(prev, list, assistantHost.id));
      },
      () => {})
      .finally(() => { if (histReqRef.current === reqId) setHistLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);

  // A burst of activity events (several conversations moving at once, or one turn's many updates) asks
  // for one listing: a trailing debounce, the listing read once the burst has been quiet for a moment.
  const historyTimerRef = React.useRef(null);
  const loadServerHistoryLater = React.useCallback(() => {
    clearTimeout(historyTimerRef.current);
    historyTimerRef.current = setTimeout(loadServerHistory, HISTORY_REFETCH_DEBOUNCE_MS);
  }, [loadServerHistory]);
  React.useEffect(() => () => clearTimeout(historyTimerRef.current), []);

  // The conversations the ASSISTANT holds are this list's other half — everything from another browser,
  // another device, or this one before its localStorage was cleared. Fetched as soon as there is a
  // session to fetch them with, so the rail is the whole history rather than only what this browser
  // happens to remember. loadServerHistory is a no-op until authed and re-identifies when the
  // addressed host changes, so this runs once per host per session.
  React.useEffect(() => { loadServerHistory(); }, [loadServerHistory]);

  // And again whenever this surface comes back to the foreground. The conversation's switches and the
  // chat list both live at the assistant, and another surface — the site in another tab, the installed
  // app on a phone — can move them while this one is backgrounded. Re-reading on the way back in is
  // what makes the toggles show the conversation's state rather than this browser's memory of it.
  React.useEffect(() => {
    // One return to the foreground fires visibilitychange AND focus, and the two say the same thing —
    // so the second is coalesced away rather than fetching the list twice every time.
    let last = 0;
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 1000) return;
      last = Date.now();
      resyncRef.current();

      // And let go of a turn POST that was open when this surface was backgrounded. A frozen page's
      // fetch is dead whether or not its promise ever settles, and while this code believes it is open
      // three things stay wrong at once: `busy` never clears, the transcript refetch is gated off
      // behind it, and the event stream's frames keep being skipped as this surface's own. The result
      // is a permanent "the assistant is typing" over a turn that finished minutes ago — which is
      // exactly the state somebody returns to after acting on a push notification.
      //
      // Letting go costs nothing: a turn is a SESSION at the assistant, not this request, so one genuinely
      // still running is restated by the stream's next attach, and one that finished is restated by
      // the re-read.
      if (abortRef.current) {
        resumedRef.current = true;
        abortRef.current.abort();
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [loadServerHistory]);

  // What the assistant pushes while this surface is open, so a conversation held in two places agrees with
  // itself. The stream carries this surface's own changes as well as the others', so a branch that must not
  // redraw what this surface's own request drew first asks `ownActivity`.
  //
  // The switches are applied from the frame, which carries them; everything else names a conversation
  // and nothing more, and is answered by re-reading. That split is deliberate: a transcript has one
  // way to be obtained, and a second streaming path for it could drift from the first.
  // The turn this surface is streaming over its own POST: { conversationId, turnId, state, queued }. It is the
  // CONVERSATION's, not this browser's — which is why Stop is a call any surface can make, and why a message typed
  // while a turn runs goes to the conversation's inbox, whoever typed it and whichever surface started the turn.
  const [liveTurn, setLiveTurn] = React.useState(null);
  // The id of the turn this surface is streaming over its own POST, which is drawn by that request and never followed.
  const ownTurnRef = React.useRef(null);
  // The conversation this surface last sent a turn on, and when that turn ended (null while it runs).
  // The changes a turn announces on the event stream are not stamped with who caused them, so this is
  // how a surface tells its own turn from somebody else's.
  const ownActivityRef = React.useRef({ convId: null, endedAt: 0 });
  // The id of the turn this surface's own request opened, which stays after `ownTurnRef` is released so
  // the turn's end can be taken off the open list.
  const ownTurnIdRef = React.useRef(null);
  // The assistant's turns that have not ended, from whichever surface opened them, kept by the event
  // stream and read whole when it (re)connects: `{ turnId, conversationId, prompt, startedBy,
  // startedAt, state: "running" | "queued", queuedBehind }`, oldest first. A conversation runs one at
  // a time, so on a conversation the first is running and the rest wait.
  const [openTurns, setOpenTurns] = React.useState([]);
  // What each conversation's inbox holds, by conversation id: the messages sent while a turn runs there, steered into
  // it or queued for a turn of their own (`PendingInput[]`, oldest first). The inbox is the conversation's, so every
  // surface shows the same rows, and each changes them by asking the assistant.
  const [inboxes, setInboxes] = React.useState({});
  // Each conversation's own rules, by conversation id (`ConversationRule[]`), read when it opens and kept by the event
  // stream; a rule switched on one surface is switched on every one.
  const [rulesBy, setRulesBy] = React.useState(/** @type {Record<string, import("./types.js").ConversationRule[]>} */ ({}));
  // Each conversation's monitors, ended ones included, by conversation id, read when it opens and kept by the event
  // stream, which says on every change, look, wake and end; `monitorsSeen` counts those changes, which reads the
  // person's whole list again where it is drawn.
  const [monitorsBy, setMonitorsBy] = React.useState(/** @type {Record<string, import("./types.js").MonitorInfo[]>} */ ({}));
  const [monitorsSeen, setMonitorsSeen] = React.useState(0);
  // What the conversation list says of each conversation besides whether a turn runs there or its inbox holds
  // anything: the asks waiting on the person (request ids, by conversation), an answer that finished while the
  // conversation was not open, and how the last turn ended when it did not end well. Kept from the event stream.
  const [asking, setAsking] = React.useState(/** @type {Record<string, string[]>} */ ({}));
  const [forming, setForming] = React.useState(/** @type {Record<string, string[]>} */ ({}));
  // Each conversation's sub-agents by conversation id, read with the conversation and kept by the event stream, which
  // tells where they all stand on every change.
  const [subagentsBy, setSubagentsBy] = React.useState(/** @type {Record<string, import("./types.js").SubagentInfo[]>} */ ({}));
  const subagentsByRef = React.useRef(subagentsBy);
  subagentsByRef.current = subagentsBy;
  const [unread, setUnread] = React.useState(/** @type {Record<string, boolean>} */ ({}));
  const [endedBadly, setEndedBadly] = React.useState(/** @type {Record<string, string>} */ ({}));
  const activeIdRef = React.useRef(activeId);
  activeIdRef.current = activeId;
  // The voice session is held further down, where what it acts with is in scope; the event stream and the followed turn
  // reach it through these.
  const agentEventRef = React.useRef(/** @type {(evt: any) => boolean} */ (() => false));
  const voiceEventRef = React.useRef(/** @type {(evt: any) => boolean} */ (() => false));
  const voiceRefreshRef = React.useRef(() => {});
  const voiceMineRef = React.useRef(false);
  const noteTurnStarted = React.useCallback((evt) => {
    setOpenTurns(prev => (prev.some(t => t.turnId === evt.turnId) ? prev : [...prev, {
      turnId: evt.turnId, conversationId: evt.conversationId, prompt: evt.prompt || "",
      startedBy: evt.startedBy || null, startedAt: evt.startedAt || null,
      queuedBehind: evt.queuedBehind || null, state: evt.queuedBehind ? "queued" : "running",
      ...(evt.unattended === true ? { unattended: true } : {}),
      ...(evt.source ? { source: evt.source } : {}),
    }]));
  }, []);
  // The turn that waited behind the one that ended begins.
  const noteTurnEnded = React.useCallback((turnId) => {
    setOpenTurns(prev => prev.filter(t => t.turnId !== turnId)
      .map(t => (t.queuedBehind === turnId ? { ...t, queuedBehind: null, state: "running" } : t)));
  }, []);
  const ownActivity = (convId) => {
    const own = ownActivityRef.current;
    return own.convId === convId && (own.endedAt === null || Date.now() - own.endedAt < 4000);
  };

  const applyTurnFrame = React.useCallback((convId, evt) => {
    setConvos(prev => prev.map(c =>
      c.id === convId ? { ...c, messages: reduceTurnFrame(c.messages, evt, profile) } : c));
  }, [profile]);

  const applyAssistantEvent = React.useCallback((evt) => {
    if (evt.type === "commands.updated") { setCommandsAsked(n => n + 1); return; }
    const id = evt.conversationId;

    // ---- the person's hands-free session opened, ended, or heard something, on any surface ----
    if (voiceEventRef.current(evt)) return;
    // ---- what an agent tells beside its turns: its commands, its settings, a word of its own ----
    if (agentEventRef.current(evt)) return;

    // ---- a turn opened, or ended, on any surface of the person's ----
    if (evt.type === "turn.started" && evt.turnId) {
      noteTurnStarted(evt);
      if (typeof id === "string") setEndedBadly(prev => { const { [id]: _, ...rest } = prev; return rest; });
      return;
    }
    if (evt.type === "turn.ended" && evt.turnId) {
      noteTurnEnded(evt.turnId);
      if (typeof id === "string") {
        setAsking(prev => { const { [id]: _, ...rest } = prev; return rest; });
        setForming(prev => { const { [id]: _, ...rest } = prev; return rest; });
        // An unattended run with nothing to tell folds into a quiet line, and nothing marks the conversation unread.
        if (evt.silent === true) setConvos(prev => prev.map(c => (c.id === id ? { ...c, messages: markSilent(c.messages) } : c)));
        // An unattended run's notification waits out the person's quiet hours: its answer says until when.
        else if (evt.notifyAfter) setConvos(prev => prev.map(c => (c.id === id ? { ...c, messages: markHeld(c.messages, evt.notifyAfter) } : c)));
        if (evt.outcome === "error" || evt.outcome === "interrupted") setEndedBadly(prev => ({ ...prev, [id]: evt.outcome }));
        else if (evt.outcome === "ok" && evt.silent !== true && id !== activeIdRef.current) setUnread(prev => ({ ...prev, [id]: true }));
      }
      return;
    }
    if (evt.type === "permission.asked" && typeof id === "string" && evt.request) {
      const rid = evt.request.requestId;
      setAsking(prev => ({ ...prev, [id]: [...(prev[id] || []).filter(r => r !== rid), rid] }));
    }
    if (evt.type === "permission.replied" && typeof id === "string") {
      setAsking(prev => {
        const left = (prev[id] || []).filter(r => r !== evt.requestId);
        const { [id]: _, ...rest } = prev;
        return left.length ? { ...rest, [id]: left } : rest;
      });
    }
    // A form an agent asks for waits on the person until it is answered, or what it sent them to do on a page is done.
    if (evt.type === "form.asked" && typeof id === "string") {
      const rid = evt.request.requestId;
      setForming(prev => ({ ...prev, [id]: [...(prev[id] || []).filter(r => r !== rid), rid] }));
    }
    if (evt.type === "form.replied" && typeof id === "string" && evt.action !== "opened") {
      setForming(prev => {
        const left = (prev[id] || []).filter(r => r !== evt.requestId);
        const { [id]: _, ...rest } = prev;
        return left.length ? { ...rest, [id]: left } : rest;
      });
    }
    if (evt.type === "inbox.updated" && typeof id === "string") {
      setInboxes(prev => ({ ...prev, [id]: Array.isArray(evt.inputs) ? evt.inputs : [] }));
      return;
    }
    // A conversation's own rules changed on some surface. Nothing is drawn in the transcript for it: the drawer is
    // where the rules stand.
    if (evt.type === "conversation.rules" && typeof id === "string") {
      setRulesBy(prev => ({ ...prev, [id]: Array.isArray(evt.rules) ? evt.rules : [] }));
      return;
    }
    // A conversation's monitors changed, looked, fired or ended: its cards, the drawer's Watching rows and its quiet lines
    // follow.
    if (evt.type === "monitors.updated" && typeof id === "string") {
      setMonitorsBy(prev => ({ ...prev, [id]: Array.isArray(evt.monitors) ? evt.monitors : [] }));
      setMonitorsSeen(n => n + 1);
      return;
    }
    // A conversation's sub-agents moved: its cards, the asks they wait on and the rows of the list follow. The parent's
    // row counts the ones that work or wait, and each sub-agent's own row carries its state; one the list has not met
    // yet is read in.
    if (evt.type === "subagents.updated" && typeof id === "string") {
      const list = Array.isArray(evt.subagents) ? evt.subagents.filter(isSubagent) : [];
      setSubagentsBy(prev => ({ ...prev, [id]: list }));
      setConvos(prev => {
        const byId = new Map(list.map(s => [s.id, s]));
        return prev.map(c => {
          if (c.id === id) {
            const live = list.filter(subagentRuns);
            return { ...c, subagentsWorking: live.length, subagentAsking: list.some(s => s.state === "waiting" && !!s.ask) };
          }
          const s = byId.get(c.id);
          return s ? { ...c, subagent: { ...c.subagent, ...s } } : c;
        });
      });
      if (list.some(s => !convosRef.current.some(c => c.id === s.id))) loadServerHistoryLater();
      return;
    }

    // ---- a picture: a job the form submitted reports here, and a turn's call reports on its turn ----
    if (COURSE_FRAMES.has(evt.type) && evt.imageId) {
      setConvos(prev => prev.map(c => {
        const messages = advanceTranscript(c.messages, evt);
        return messages === c.messages ? c : { ...c, messages };
      }));
      if (evt.type === "image.ready" && evt.image) picsRef.current.learn(evt.image);
    }
    if (evt.type === "image.kept" || evt.type === "image.discarded") {
      picsRef.current.decided(evt.imageId, evt.type === "image.kept" ? "kept" : "discarded");
      return;
    }

    // An ask, or its answer, names the conversation it waits in: whichever surface shows that conversation
    // shows it, deduplicated against the same ask on a turn's own stream.
    if (["permission.asked", "permission.replied", "form.asked", "form.replied"].includes(evt.type) && typeof id === "string") {
      applyTurnFrame(id, evt);
      return;
    }

    // The stream no longer holds what this surface missed, so the listing is the only account left.
    if (evt.type === "log.gap") { loadServerHistory(); return; }

    if (typeof id !== "string") return;

    // A proposal somebody else's surface is deciding, or decided: the card follows it. One that is not
    // on this surface's screen is restated by the conversation's next read.
    if (evt.type === "confirmation.pending") {
      if (ownActivity(id)) return;
      setConvos(prev => prev.map(c => (c.id === id && !c.messages.some(m => m.live) ? { ...c, stale: true } : c)));
      return;
    }
    if (evt.type === "confirmation.running") {
      // A proposal running was confirmed; a change or an edit running is being kept or undone.
      setConvos(prev => prev.map(c => c.id !== id ? c : {
        ...c,
        messages: c.messages.map(m => (m.role === "command" && m.token === evt.handle && m.state === "proposed")
          ? { ...m, state: isChange(m) ? "deciding" : "confirmed" } : m),
      }));
      return;
    }
    if (evt.type === "confirmation.resolved") {
      setConvos(prev => prev.map(c => c.id !== id ? c : {
        ...c, messages: settleProposal(c.messages, evt.handle, evt.resolution, profile),
      }));
      return;
    }

    if (evt.type === "conversation.switches") {
      // Say it in the transcript too, not only on the toggle. A switch moved elsewhere changes what
      // the NEXT turn on this conversation does, and a toggle sliding over on its own reads as a
      // glitch — the same line the surface that moved it wrote is what makes it an event that
      // happened. The frame states where the switch now stands, so a client applying it lands where a
      // listing would.
      setConvos(prev => prev.map(c => {
        if (c.id !== id) return c;
        const on = !!evt.think;
        const next = { ...c, think: on };
        // Only a conversation whose value this surface already knew can have seen it change; the
        // first read of a switch is not somebody moving it.
        if (typeof c.think === "boolean" && c.think !== on && c.messages.length > 0) {
          next.messages = [...c.messages, {
            role: "toggle", toggle: "thinking", on, label: toggleCopy.thinking[on ? "on" : "off"], at: Date.now(),
          }];
        }
        return next;
      }));
      return;
    }

    if (evt.type === "conversation.deleted") {
      setConvos(prev => {
        const marked = pastDeletedIn(prev, id);
        const next = marked.filter(c => c.id !== id);
        if (next.length === prev.length) return marked;
        // Deleted out from under us: fall back to the next chat rather than leaving a dead selection.
        setActiveId(current => (current === id ? (next[0]?.id || null) : current));
        return next;
      });
      return;
    }

    if (evt.type === "conversation.started") { loadServerHistory(); return; }

    if (evt.type === "conversation.activity" || evt.type === "conversation.updated") {
      // The rail's title and order come from the listing. The transcript is marked behind only for a
      // conversation this surface is NOT watching live — one it mirrored frame by frame already holds
      // what the turn produced, and refetching would replace it with an identical copy mid-render.
      picsRef.current.reload();
      if (ownActivity(id)) { loadServerHistoryLater(); return; }
      setConvos(prev => prev.map(c => (c.id === id && !c.messages.some(m => m.live)
        ? { ...c, stale: true } : c)));
      loadServerHistoryLater();
    }
  }, [loadServerHistory, loadServerHistoryLater, applyTurnFrame, profile, toggleCopy, noteTurnStarted, noteTurnEnded]);

  // Read through refs by callbacks that must see the current turn and the open turns without being rebuilt with them.
  const liveTurnRef = React.useRef(liveTurn);
  liveTurnRef.current = liveTurn;
  const openTurnsRef = React.useRef(openTurns);
  openTurnsRef.current = openTurns;

  // A reconnected stream knows nothing about the gap it was down for, so the listing is re-read: it
  // restates every conversation's switches, and its turn counts are what say whether a transcript
  // actually moved on. Marking the open one behind unconditionally would refetch it on every
  // reconnect — a proxy timeout is ordinary — and each refetch would drop the rows only this browser
  // holds, so the merge decides that from the counts instead.
  // The turns that have not ended, read whole: on arrival, and wherever the event stream may have missed
  // a start or an end. An assistant with no list of them is one whose turns are mirrored on its stream.
  const loadTurns = React.useCallback(() => {
    if (!assistantHost || !assistantUsable || !assistantAuthed) return;
    const client = clientFor(assistantHost.id);
    if (typeof client.turns !== "function") return;
    client.turns().then(
      // A turn nobody started stays marked so, with what started it, when the listing does not say it as its
      // `turn.started` did.
      (list) => setOpenTurns(prev => list.map(t => {
        const known = prev.find(p => p.turnId === t.turnId) || {};
        const unattended = t.unattended || known.unattended;
        const source = t.source || known.source;
        return {
          ...t, state: t.queuedBehind ? "queued" : (t.state || "running"),
          ...(unattended ? { unattended: true } : {}), ...(source ? { source } : {}),
        };
      })),
      () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);
  loadTurnsRef.current = loadTurns;
  React.useEffect(() => { loadTurns(); }, [loadTurns]);

  // A turn running on another surface, on the conversation on screen, is followed frame by frame: the
  // prompt and the answer so far appear, and the rest is drawn as it is written. What was drawn is the
  // assistant's own stream, so when it ends the conversation is read again and that is what stays.
  const followRef = React.useRef(null);
  const [followed, setFollowed] = React.useState(0);
  // A turn is followed once; one whose end has not yet been heard is not followed again.
  const followedIds = React.useRef(new Set());
  React.useEffect(() => {
    const cur = followRef.current;
    // This surface's own request is being drawn by that request; one that has not yet learned its turn's
    // id cannot tell its own turn from another's, so it follows nothing until it does.
    const own = ownActivityRef.current;
    const ownPending = own.convId === activeId && own.endedAt === null && ownTurnRef.current === null;
    const want = ownPending ? null : openTurns.find(t => t.conversationId === activeId
      && t.state === "running" && t.turnId !== ownTurnRef.current && t.turnId !== ownTurnIdRef.current
      && !followedIds.current.has(t.turnId));
    // Looking at another conversation lets go of the draft. A turn that has ended is not let go of: its
    // stream is about to say so itself, and is what finishes the draft.
    if (cur && cur.convId !== activeId) { cur.ctrl.abort(); followRef.current = null; }
    if (!want || followRef.current || !assistantHost || !assistantUsable || !assistantAuthed) return;
    const client = clientFor(assistantHost.id);
    if (typeof client.follow !== "function") return;

    const ctrl = new AbortController();
    const convId = want.conversationId;
    followRef.current = { turnId: want.turnId, convId, ctrl };
    followedIds.current.add(want.turnId);
    // A turn a voice session this surface holds opened is spoken as it is written, as one asked for here would be.
    if (voiceMineRef.current) {
      if (spokenRef.current) spokenRef.current.stop();
      spokenRef.current = createSpokenReply({ onIdle: () => setSaying(false) });
    }
    const began = Date.parse(want.startedAt) || Date.now();
    setConvos(prev => prev.map(c => (c.id !== convId ? c : {
      ...c,
      messages: markRun([...c.messages.filter(m => !m.live),
        { role: "user", content: want.prompt, ts: began, live: true },
        { role: "assistant", content: "", live: true, startedAt: began }], want),
    })));
    client.follow(want.turnId, {
      signal: ctrl.signal, conversationId: convId,
      onEvent: (ev) => {
        // What this surface does not draw from a turn it did not ask for: its start, the audio, a gap. Its start says
        // whether nobody started it, which its answer says too.
        if (ev.type === "turn.admitted") {
          const run = { unattended: !!ev.unattended, source: ev.source };
          setConvos(prev => prev.map(c => (c.id === convId ? { ...c, messages: markRun(c.messages, run) } : c)));
          return;
        }
        if (ev.type === "audio.delta") {
          if (voiceMineRef.current && spokenRef.current) { setSaying(true); spokenRef.current.push(ev); }
          return;
        }
        if (ev.type === "log.gap") return;
        setConvos(prev => prev.map(c =>
          c.id === convId ? { ...c, messages: reduceTurnFrame(c.messages, ev, profile) } : c));
      },
    }).catch(() => {}).finally(() => {
      if (followRef.current && followRef.current.ctrl === ctrl) followRef.current = null;
      setFollowed(n => n + 1);   // another turn may be waiting to be followed
      const left = ctrl.signal.aborted;
      if (left) followedIds.current.delete(want.turnId);
      setConvos(prev => prev.map(c => (c.id !== convId ? c : left
        // Looked away from: what was drawn is partial, and is dropped.
        ? { ...c, messages: c.messages.filter(m => !m.live) }
        // Ended: the conversation as the assistant recorded it replaces the draft.
        : { ...c, stale: true, messages: c.messages.map(m => (m.live ? { ...m, live: false } : m)) })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the open turns and the conversation on screen decide what is followed; the rest is read when it starts
  }, [openTurns, activeId, followed, assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);
  React.useEffect(() => () => { if (followRef.current) followRef.current.ctrl.abort(); }, []);

  // The open conversation's inbox, read when it opens and whenever the stream may have missed a change to it.
  const [inboxRead, setInboxRead] = React.useState(0);
  React.useEffect(() => {
    if (!activeId || !assistantHost || !assistantUsable || !assistantAuthed) return undefined;
    const client = clientFor(assistantHost.id);
    if (typeof client.inbox !== "function") return undefined;
    const ctrl = new AbortController();
    client.inbox(activeId, { signal: ctrl.signal })
      .then(inputs => setInboxes(prev => ({ ...prev, [activeId]: inputs })))
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, read when the conversation opens
  }, [activeId, inboxRead, assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);

  // The client of the assistant this surface addresses, while it answers and the person is signed in to it.
  const liveClient = assistantHost && assistantUsable && assistantAuthed ? clientFor(assistantHost.id) : null;
  // The open conversation's own rules, read when it opens and whenever the stream may have missed a change to them. A
  // client without the routes offers no rules.
  const offersRules = !!(liveClient && typeof liveClient.conversationRules === "function"
    && typeof liveClient.setConversationRule === "function");
  React.useEffect(() => {
    if (!activeId || !offersRules) return undefined;
    const ctrl = new AbortController();
    liveClient.conversationRules(activeId, { signal: ctrl.signal })
      .then(rules => setRulesBy(prev => ({ ...prev, [activeId]: rules })))
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, read when the conversation opens
  }, [activeId, inboxRead, offersRules, assistantHost && assistantHost.id]);

  // The open conversation's monitors, read when it opens and whenever the stream may have missed a change to them. A
  // client without the monitor calls offers no monitors.
  const offersMonitors = !!(liveClient && typeof liveClient.conversationMonitors === "function" && typeof liveClient.stopMonitor === "function");
  const readMonitors = React.useCallback((convId, signal) => {
    if (!offersMonitors || !convId) return Promise.resolve();
    return liveClient.conversationMonitors(convId, signal ? { signal } : undefined)
      .then(list => setMonitorsBy(prev => ({ ...prev, [convId]: list })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, which offersMonitors follows
  }, [offersMonitors, assistantHost && assistantHost.id]);
  React.useEffect(() => {
    if (!activeId || !offersMonitors) return undefined;
    const ctrl = new AbortController();
    readMonitors(activeId, ctrl.signal).catch(() => {});
    return () => ctrl.abort();
  }, [activeId, inboxRead, offersMonitors, readMonitors]);
  // The person stops a monitor; one already ended is read again rather than reported.
  const stopMonitor = React.useCallback((monitor) => liveClient.stopMonitor(monitor.id)
    .catch((e) => { if (!(e && e.status === 404)) throw e; })
    .then(() => { setMonitorsSeen(n => n + 1); return readMonitors(monitor.conversationId).catch(() => {}); }),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the client is the host's, which readMonitors follows
  [readMonitors]);
  const monitorsHere = offersMonitors && activeId ? monitorsBy[activeId] || null : null;
  const monitorHandle = React.useMemo(() => (offersMonitors ? {
    current: (m) => (monitorsBy[m.conversationId] || []).find(x => x.id === m.id) || m,
    onStop: stopMonitor,
  } : undefined), [offersMonitors, monitorsBy, stopMonitor]);
  // The open conversation, begun when there is none: what is set before anything was said is set there.
  const beginConversation = () => {
    if (activeId) return activeId;
    const c = { id: uid(), title: NEW_CHAT_TITLE, messages: [], created: Date.now(), hostId: assistantHost && assistantHost.id };
    setConvos(prev => [c, ...prev]);
    setActiveId(c.id);
    return c.id;
  };
  const agentWork = useAgentWork({
    client: liveClient, clientKey: assistantHost && assistantHost.id, conversationId: activeId, version: inboxRead, setConvos, begin: beginConversation,
  });
  agentEventRef.current = agentWork.onEvent;
  // The Monitors view lists every monitor the person holds.
  const offersMonitorList = !!(liveClient && typeof liveClient.monitors === "function" && typeof liveClient.stopMonitor === "function");
  const notesHere = React.useMemo(() => monitorNotes(monitorsHere), [monitorsHere]);

  const resyncAfterGap = React.useCallback(() => {
    loadServerHistory(); loadTurns(); picsRef.current.reload(); setInboxRead(n => n + 1); voiceRefreshRef.current();
  }, [loadServerHistory, loadTurns]);
  resyncRef.current = resyncAfterGap;

  useConversationStream({
    client: assistantHost ? clientFor(assistantHost.id) : null,
    clientKey: assistantHost && assistantHost.id,
    enabled: !!(assistantHost && assistantUsable && assistantAuthed),
    onEvent: applyAssistantEvent,
    onResync: resyncAfterGap,
  });

  // Switching conversations abandons whatever was being rendered for the old one's turn: the old turn goes on running
  // without us.
  React.useEffect(() => { setLiveTurn(null); }, [activeId]);

  // Fetch the open conversation's detail when we are missing either half of it: its transcript (a
  // chat this browser has never seen) or its switches (which the assistant owns, so the composer cannot
  // know them until it asks). The response carries the switches already resolved against the host's
  // configured default, so the toggles show what the next turn will actually do rather than a guess
  // this browser made about an unset value.
  React.useEffect(() => {
    if (!assistantHost || !assistantAuthed) return;
    const c = convos.find(x => x.id === activeId);
    if (!c) return;
    if (c.hostId && c.hostId !== assistantHost.id) return;

    // `stale` is set by a conversation.activity event: the log grew somewhere else, so the transcript
    // this browser holds is behind. Deferred while a turn is streaming HERE — replacing the messages
    // mid-stream would tear out the bubble being written into — and picked up when it finishes, which
    // is why `busy` is a dependency.
    const wantsHistory = (c.remote && !c.loaded && !(c.messages && c.messages.length > 0))
      || (c.stale && !busy);
    const wantsSwitches = typeof c.think !== "boolean";
    // Its sub-agents are read with it, once, and kept by the event stream after.
    const wantsSubagents = !!c.remote && !(c.id in subagentsByRef.current);
    if (!wantsHistory && !wantsSwitches && !wantsSubagents) return;

    let cancelled = false;
    clientFor(assistantHost.id).conversation(c.id).then(
      (data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.subagents)) {
          setSubagentsBy(prev => ({ ...prev, [c.id]: data.subagents.filter(isSubagent) }));
        } else {
          setSubagentsBy(prev => ({ ...prev, [c.id]: [] }));
        }
        setConvos(prev => prev.map((x) => {
          if (x.id !== c.id) return x;
          const next = { ...x, think: !!(data && data.think) };
          if (data && data.branchedFrom) next.branchedFrom = data.branchedFrom;
          if (data && data.subagent) next.subagent = data.subagent;
          return wantsHistory
            ? { ...next, messages: keepVoiceLines(scaffoldConversation(data, profile), x.messages), loaded: true, stale: false }
            : next;
        }));
      },
      () => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (in deps); convos is intentionally excluded (depping it would refetch on every streamed message) in favour of the scalars read off the open one
  }, [activeId, assistantHost && assistantHost.id, assistantAuthed, activeListed, activeStale, busy]);

  // ===== Review mode =====
  // Replaying someone ELSE's conversation, read-only. The review transcript DTO is deliberately the
  // same shape as the caller's own history, so it goes through the very same scaffoldHistory →
  // ChatThread path — a reviewer sees what that person saw, drawn by the same components, and there
  // is no second renderer able to drift from this one.
  const [reviewMessages, setReviewMessages] = React.useState(null);
  const [reviewState, setReviewState] = React.useState("idle");

  React.useEffect(() => {
    if (!review || !review.conversation || !loadTranscript) { setReviewMessages(null); setReviewState("idle"); return undefined; }
    let cancelled = false;
    setReviewState("loading");
    setReviewMessages(null);
    loadTranscript(review.hostId, review.conversation.id).then(
      (data) => {
        if (cancelled) return;
        setReviewMessages(scaffoldHistory(data && data.entries, profile));
        setReviewState("ready");
      },
      () => { if (!cancelled) setReviewState("error"); },
    );
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the review subject; loadTranscript is the surface's fixed capability, not state
  }, [review]);

  const prevUsableRef = React.useRef(assistantUsable);
  const prevHostRef = React.useRef(assistantHost && assistantHost.id);
  React.useEffect(() => {
    const hostId = assistantHost && assistantHost.id;
    // The assistant going away is said once, in the conversation on screen; its coming back says nothing
    // and takes that line away, so an unsteady connection leaves no trail of notices behind it.
    if (prevHostRef.current === hostId && prevUsableRef.current !== assistantUsable) {
      if (assistantUsable) {
        setConvos(prev => prev.map(c => (c.messages.some(isConnectionNote)
          ? { ...c, messages: c.messages.filter(m => !isConnectionNote(m)) } : c)));
      } else if (activeId) {
        const others = (assistantHosts || []).filter(h => h.id !== hostId).map(h => h.name);
        const note = { role: "system", kind: "assistant-down", host: (assistantHost && assistantHost.name) || "This host", others: others, at: Date.now() };
        setConvos(prev => prev.map(c =>
          (c.id === activeId && c.messages.length > 0 && !c.messages.some(isConnectionNote))
            ? { ...c, messages: [...c.messages, note] } : c));
      }
    }
    prevUsableRef.current = assistantUsable;
    prevHostRef.current = hostId;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ref-based edge detector on the usable-flip; the extra values are read once at the transition, minimal deps keep the edge correct
  }, [assistantUsable, assistantHost && assistantHost.id, activeId]);

  const { scrollToBottom, onScroll: followScroll } = follow;
  // The conversation opened at a turn stands there; any other is read from its end, one that shows the turn no more too.
  const [place, setPlace] = React.useState(/** @type {{ id: string, recordId?: number, at: string, from: string, under: any, seen: boolean } | null} */ (null));
  const placeHere = place && place.id === activeId ? place : null;
  const turnHere = placeHere && placeHere.recordId ? { recordId: placeHere.recordId, seen: placeHere.seen } : null;
  const atPlace = !!turnHere;
  React.useEffect(() => { if (!atPlace) scrollToBottom(); }, [activeId, atPlace, scrollToBottom]);
  // Any other way to another conversation leaves the place behind.
  React.useEffect(() => { setPlace(prev => (prev && prev.id !== activeId ? null : prev)); }, [activeId]);
  const placeRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // Where the thread was put for the place, once its transcript is here; a scroll away from it is the person's.
  const putRef = React.useRef(/** @type {{ of: string, top: number } | null} */ (null));
  const placeOf = turnHere ? placeHere.id + ":" + turnHere.recordId : null;
  React.useLayoutEffect(() => {
    const el = scrollRef.current;
    const turn = placeRef.current;
    if (!placeOf) { putRef.current = null; return; }
    if (!el || !turn || (putRef.current && putRef.current.of === placeOf)) return;
    const from = turn.getBoundingClientRect();
    const view = el.getBoundingClientRect();
    el.scrollTop += from.top - view.top - Math.max(16, (view.height - from.height) / 2);
    putRef.current = { of: placeOf, top: el.scrollTop };
    followScroll();
  }, [placeOf, active && active.messages, followScroll]);

  const onThreadScroll = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    followScroll();
    setLifted(el.scrollTop > 0);
    if (putRef.current && Math.abs(el.scrollTop - putRef.current.top) > 2) {
      setPlace(prev => (prev && !prev.seen ? { ...prev, seen: true } : prev));
    }
  }, [followScroll]);

  // A deliberate pick, which is a different act from the retarget below: this one is the person
  // choosing which assistant they talk to, so the surface is told to keep it.
  const pickAssistantHost = (id) => {
    if (!onSelectAssistantHost) return;
    const next = (assistantHosts || []).find(h => h.id === id);
    onSelectAssistantHost(id, { chosen: true });
    if (activeId && next) {
      setConvos(prev => prev.map(c => (c.id === activeId && c.messages.length > 0)
        ? { ...c, messages: [...c.messages, { role: "scope", label: "Now talking to " + titleOf(next), name: titleOf(next), at: Date.now() }] }
        : c));
    }
  };

  // A conversation lives on the assistant that holds it, so opening one targets that assistant — the
  // subject decides where we're talking. A conversation whose assistant isn't among those offered is
  // opened without retargeting; the history load below then declines it rather than asking the wrong
  // one.
  //
  // Derived from what was opened, so it is NOT a choice and is not kept: reading yesterday's
  // conversation should not silently move which assistant this account talks to.
  const pickChat = (id) => {
    const c = convos.find(x => x.id === id);
    const want = c && c.hostId;
    if (want && want !== (assistantHost && assistantHost.id)
        && onSelectAssistantHost && (assistantHosts || []).some(h => h.id === want)) {
      onSelectAssistantHost(want);
    }
    setActiveId(id);
    setUnread(prev => { const { [id]: _, ...rest } = prev; return rest; });
  };

  // `quiet` opens it without taking the keyboard: a page going back to its empty conversation is
  // leaving one, not starting to write.
  const newChat = (opts) => {
    const hostId = assistantHost && assistantHost.id;
    const id = uid();
    // Opened at once, so pressing the button is never a wait. What it is CALLED is the assistant's, and
    // the row below is replaced by the assistant's own the moment it answers — this is the one
    // conversation the assistant has no opinion on yet, and it carries the name the wire contract
    // states for exactly that window so nothing changes under the person when the answer lands.
    setConvos(prev => [{ id, title: NEW_CHAT_TITLE, messages: [], created: Date.now(), hostId }, ...prev]);
    setActiveId(id);
    setInput("");
    if (!(opts && opts.quiet) && taRef.current) taRef.current.focus();

    // The id is ours to pick, but the conversation is the assistant's to create — so a chat opened here
    // exists, is named, and is resumable from another device before anything is said in it. The answer
    // carries the whole row, which REPLACES what was put up above: adopting it is what makes this
    // surface show the same conversation every other surface will read out of the listing, rather than
    // its own idea of one. A failure leaves the local row standing — the first turn creates the
    // conversation anyway, so what is lost is the early visibility, not the chat.
    if (hostId && assistantUsable && assistantAuthed) {
      clientFor(hostId).runCommand("new", { conversationId: id }).then(
        (result) => {
          if (!result || !result.conversation) return;
          const adopted = adoptServerConversation(result.conversation, hostId);
          setConvos(prev => prev.map(c => (c.id === adopted.id ? { ...c, ...adopted } : c)));
        },
        () => {});
    }
  };
  // Delete is offered where the client has the call.
  const offersDelete = !!(hostClient && typeof hostClient.deleteConversation === "function");
  const deleteChat = (id, e) => {
    if (e) e.stopPropagation();
    const chat = convos.find(c => c.id === id);
    const hostId = (chat && chat.hostId) || (assistantHost && assistantHost.id);
    // One already gone is deleted; anything else that fails puts the conversation back and says so.
    const gone = () => setConvos(prev => pastDeletedIn(prev, id));
    if (hostId) clientFor(hostId).deleteConversation(id).then(gone, (failure) => {
      if (failure && failure.status === 404) { gone(); return; }
      if (chat) setConvos(prev => (prev.some(c => c.id === id) ? prev : prev.concat(chat).sort((a, b) => (b.lastActivity || b.created || 0) - (a.lastActivity || a.created || 0))));
      toast.error("\u201c" + (chat ? conversationTitle(chat) : "The chat") + "\u201d could not be deleted");
    });
    setConvos(prev => {
      const next = prev.filter(c => c.id !== id);
      if (id === activeId) setActiveId(next[0]?.id || null);
      return next;
    });
  };
  // Rename is offered where the client has the call. The name stands at once, and goes back when it could not be kept.
  const offersRename = !!(hostClient && typeof hostClient.renameConversation === "function");
  const [renaming, setRenaming] = React.useState(/** @type {string | null} */ (null));
  const renameChat = (id, title) => {
    setRenaming(null);
    const chat = convos.find(c => c.id === id);
    const hostId = (chat && chat.hostId) || (assistantHost && assistantHost.id);
    if (!chat || !hostId) return;
    const put = (name) => setConvos(prev => prev.map(c => (c.id === id ? { ...c, title: name } : c)));
    put(title);
    clientFor(hostId).renameConversation(id, title).then((r) => { if (r && r.title) put(r.title); }, (e) => {
      put(chat.title);
      toast.error("\u201c" + conversationTitle(chat) + "\u201d could not be renamed" + (e && e.userMessage ? ": " + e.userMessage : ""));
    });
  };
  // A row of a list with its name being written, in place of what the row holds.
  const renameField = (c) => <RenameField name={conversationTitle(c)} onSave={(name) => renameChat(c.id, name)} onCancel={() => setRenaming(null)} />;
  // Record how the user judged one of their own answers. Applied to the bubble immediately and NOT
  // rolled back on failure: the vote is a courtesy, and yanking a thumb back out from under someone
  // mid-sentence is a worse outcome than a verdict that silently didn't reach the assistant. The next
  // history load is authoritative either way, since the assistant is what the bubble is rebuilt from.
  const rateTurn = (turnId, rating, note) => {
    if (!turnId) return;
    const chat = convos.find(c => c.id === activeId);
    const hostId = (chat && chat.hostId) || (assistantHost && assistantHost.id);
    if (!hostId) return;

    setConvos(prev => prev.map(c => c.id !== activeId ? c : {
      ...c,
      messages: c.messages.map(m => m.turnId !== turnId ? m : {
        ...m,
        feedback: rating ? { rating, note: note || null } : null,
      }),
    }));

    clientFor(hostId).feedback(activeId, turnId, { rating, note }).catch(() => {});
  };

  const setMessages = (updater) => {
    setConvos(prev => prev.map(c => {
      if (c.id !== activeId) return c;
      const messages = typeof updater === "function" ? updater(c.messages) : updater;
      return { ...c, messages };
    }));
  };

  // Sends a turn. `continuation` is `continue` (the last answer was cut off and goes on as a turn with no prompt of the
  // person's) or `resume` (an answer that stopped part-way goes on as the same turn); neither carries a message, so
  // none is drawn for the person.
  // `rewind` takes the conversation back first, in the same request: `through` is the last turn it keeps (`0` for none)
  // and `keep` the transcript up to the message sent again, which is all the chat shows until the answer comes. A
  // request the assistant refuses puts the transcript back as it stood.
  const sendLive = async (convId, text, userMsg, answers, attachmentIds, continuation, rewind) => {
    ownActivityRef.current = { convId, endedAt: null };
    ownTurnIdRef.current = null;
    // Deliberately does NOT name the conversation from the prompt. The assistant names it — first prompt,
    // one line, capped at 80 with an ellipsis — and derives that ONCE for every surface. A copy of the
    // rule here was capped at 40 with no ellipsis, so a first prompt longer than that read one way in
    // the browser that typed it and another way everywhere else, permanently: the merge only ever
    // filled an empty title, so the assistant's real name never replaced it. The name arrives with the next
    // listing read, which the turn's own completion triggers.
    let before = null;
    setConvos(prev => prev.map(c => (c.id !== convId ? c : {
      ...c, lastActivity: Date.now(),
      messages: [...(rewind ? ((before = c.messages), rewind.keep) : c.messages), ...(continuation ? [] : [{ ...userMsg, live: true }]),
        { role: "assistant", content: "", live: true, startedAt: Date.now(), ...(continuation === "continue" ? { continues: true } : {}) }],
    })));

    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    // Whether the assistant took the turn: from then on it runs whether or not this window follows it.
    let turnBegan = false;
    // Whether the conversation's inbox took the message instead, to wait for another turn.
    let held = false;

    // One answer is read aloud at a time: a new turn silences the last one rather than talking over
    // it. The player is opened before the request so the first frame has somewhere to land.
    if (spokenRef.current) spokenRef.current.stop();
    spokenRef.current = speakRef.current ? createSpokenReply({ onIdle: () => setSaying(false) }) : null;

    // This POST's frames are applied here directly: the event stream names the turn's conversation and nothing more,
    // so the surface that asked for the turn draws it from its own request alone.
    const applyFrame = (ev) => {
      // Another turn goes first: one that a message sent elsewhere opened, which takes this one as a steer, or the one that
      // tells the reports that waited, after which this one has a turn of its own. What was drawn for this message comes
      // back out, and the inbox row stands for it until it is delivered.
      if (ev.type === "input.held") {
        held = true;
        setConvos(prev => prev.map(c =>
          c.id === convId ? { ...c, messages: c.messages.filter(m => !m.live) } : c));
        return;
      }
      // The turn is addressed from here on: Stop reaches it by this id.
      if (ev.type === "turn.admitted") {
        turnBegan = true;
        ownTurnRef.current = ev.turnId;
        ownTurnIdRef.current = ev.turnId;
        setLiveTurn({ conversationId: convId, turnId: ev.turnId, state: "running", queued: [] });
        // Behind another turn on this conversation: the answer says it is waiting until that one ends.
        if (ev.queuedBehind) {
          setConvos(prev => prev.map(c =>
            c.id === convId ? { ...c, messages: reduceTurnFrame(c.messages, ev, profile) } : c));
        }
        return;
      }
      // Audio is played, never rendered: it belongs to no message and changes no state, so it is
      // handled here rather than in the reducer.
      if (ev.type === "audio.delta") {
        if (spokenRef.current) { setSaying(true); spokenRef.current.push(ev); }
        return;
      }
      if (ev.type === "image.ready" && ev.image) picsRef.current.learn(ev.image);
      setConvos(prev => {
        const next = prev.map(c =>
          c.id === convId ? { ...c, messages: reduceTurnFrame(c.messages, ev, profile) } : c);
        // A branch's finished turn is what lists it under the message it was sent from, so the original
        // this browser holds is behind from here and is read again when it is next opened.
        const here = ev.type === "turn.final" ? next.find(c => c.id === convId) : null;
        const parent = here && here.branchedFrom && here.branchedFrom.conversationId;
        return parent ? next.map(c => (c.id === parent ? { ...c, stale: true } : c)) : next;
      });
    };

    try {
      // Answers to the questions just asked are a turn of their own, and need no words beside them.
      const prompt = continuation || answers || (attachmentIds && attachmentIds.length) ? text
        : (text || "[The user sent a voice note; transcription was unavailable.]");
      // Whatever the product has open that the turn should see (a draft under review).
      const extras = turnExtras ? turnExtras() : null;
      // Thinking is NOT sent: it is the conversation's, held by the assistant and read when the turn
      // runs. Sending it would let this browser contradict what the conversation carries, and two
      // surfaces on one conversation would then disagree about what it is set to.
      const request = continuation
        ? { conversationId: convId, ...(continuation === "resume" ? { resume: true } : { continue: true }), speak: speakRef.current || undefined }
        : { prompt, answers, conversationId: convId, ...extras, speak: speakRef.current || undefined,
          attachments: attachmentIds && attachmentIds.length ? attachmentIds : undefined,
          rewindThrough: rewind ? rewind.through : undefined };
      await clientFor(assistantHost.id).turn(request, { onEvent: applyFrame, signal: ctrl.signal });
    } catch (e) {
      const aborted = e && e.name === "AbortError";
      // Came back to the foreground and dropped a connection we could not have kept. Nothing is
      // written into the transcript — this surface does not know what the turn did, and the assistant's
      // own record is about to say. Marking it stale is what asks for that re-read.
      if (aborted && resumedRef.current) {
        resumedRef.current = false;
        setConvos(prev => prev.map(c => c.id !== convId ? c : { ...c, stale: true }));
        return;
      }
      // The connection dropped after the turn began: the turn is the conversation's and runs on without this
      // window, so the conversation is read again and the running turn followed from the event stream, as when the
      // window comes back to it.
      if (!aborted && !(e && e.code) && turnBegan) {
        setConvos(prev => prev.map(c => c.id !== convId ? c : { ...c, stale: true }));
        return;
      }
      // The assistant refused to take the conversation back: the transcript stands as it did, and says why.
      if (rewind && before && !aborted && !turnBegan) {
        const gone = !!(e && e.code === 400 && e.envCode === "rewind-unknown");
        const why = gone
          ? "The message it was taken back from is no longer in the conversation, so it can\u2019t be sent again. The history is read again."
          : refusalWords(e, assistantHost);
        setConvos(prev => prev.map(c => (c.id !== convId ? c : {
          ...(gone ? { ...c, stale: true } : c), messages: [...before.map(m => (m.live ? { ...m, live: false } : m)), { role: "notice", label: why, at: Date.now() }],
        })));
        return;
      }
      const reason = refusalWords(e, assistantHost);
      const signIn = !!(e && e.envCode === "grant-ended");
      setConvos(prev => prev.map(c => {
        if (c.id !== convId) return c;
        const msgs = c.messages.slice();
        const lastIdx = msgs.length - 1;
        const bubble = msgs[lastIdx];
        if (!bubble || bubble.role !== "assistant") return c;
        const finalized = aborted
          ? { ...bubble, content: bubble.content || "_Stopped._" }
          : bubble.content
            ? { ...bubble, error: true, errorText: "Interrupted \u2014 the assistant connection dropped.", endedAt: Date.now() }
            : { ...bubble, error: true, errorText: reason, endedAt: Date.now(), ...(signIn ? { signIn: true } : {}) };
        // The stream ended without a done frame — still surface any gathered evidence.
        msgs[lastIdx] = promotePendingCards(finalized);
        return { ...c, messages: msgs };
      }));
    } finally {
      setBusy(false);
      picsRef.current.reload();
      resumedRef.current = false;
      abortRef.current = null;
      const waiting = turnSettledRef.current;
      turnSettledRef.current = [];
      waiting.forEach((resolve) => resolve());
      // The turn this request opened has ended for this surface; the event stream's word may follow, or
      // may not have been heard, and the composer must not wait on it.
      if (ownTurnIdRef.current) { noteTurnEnded(ownTurnIdRef.current); ownTurnIdRef.current = null; }
      // The queue outlives the request by design — the last sentences arrive with the terminal frame —
      // so this releases the player rather than stopping it. Stopping is what `stop` and the next turn
      // do, because those are the moments somebody decided not to listen.
      spokenRef.current = null;
      // Stop skipping the event stream's copy: from here the stream is this surface's only source, and
      // the next attach on this conversation is what re-establishes it.
      ownTurnRef.current = null;
      // What this surface just watched is already in its transcript, so the turn is counted here and
      // the changes that announce it are not read as news from elsewhere. A held message opened no turn: the one it waits
      // for is followed from the event stream, which may have told of its start while this request was still open.
      ownActivityRef.current = held ? { convId: null, endedAt: 0 } : { convId, endedAt: Date.now() };
      if (held) setFollowed(n => n + 1);
      setConvos(prev => prev.map(c => c.id !== convId ? c : {
        ...c,
        turns: typeof c.turns === "number" && !held ? c.turns + 1 : c.turns,
        messages: c.messages.map(m => (m.live ? { ...m, live: false } : m)),
      }));
      setLiveTurn(prev => (prev && prev.conversationId === convId ? null : prev));
    }
  };

  // The form's job, sent to the assistant. The person's message is put up at once as the prompt with its
  // picture waiting; the course of the job comes back on the event stream and the assistant records the
  // finished picture as a turn, which the conversation's next read restates.
  const submitImage = async (job) => {
    if (!hostClient || typeof hostClient.submitImage !== "function") throw new Error("no pictures");
    let convId = activeId;
    if (!convId) {
      convId = uid();
      const c = { id: convId, title: NEW_CHAT_TITLE, messages: [], created: Date.now(), hostId: assistantHost && assistantHost.id };
      setConvos(prev => [c, ...prev]);
      setActiveId(convId);
    }
    const { imageId } = await hostClient.submitImage({ conversationId: convId, job });
    const picture = pendingPicture({ id: imageId, job: jobOfArguments(job) });
    setConvos(prev => prev.map(c => (c.id !== convId ? c : {
      ...c, lastActivity: Date.now(),
      messages: [...c.messages, { role: "user", content: job.prompt, ts: Date.now(), picture }],
    })));
    return imageId;
  };
  // Opens the form on a job as it ran, or on the preset's defaults with the composer's words as the prompt.
  const openImageForm = (job) => {
    refreshImagePresets();
    setImageForm(f => ({ open: true, job: job && job.prompt !== undefined ? job : null, prompt: input.trim(), nonce: f.nonce + 1 }));
  };
  const cancelPicture = (id) => { if (hostClient && typeof hostClient.cancelImage === "function") hostClient.cancelImage(id).catch(() => {}); };
  const offersPictures = !!imagePresets;
  const drawsPictures = !!(imagePresets && imagePresets.available);

  const send = async (override) => {
    // Send while a message is being edited asks once, then sends it in a new chat.
    if (editing && typeof override !== "string") { sendEdited(); return; }
    const text = (typeof override === "string" ? override : input).trim();
    // What is attached goes with a message typed here, never with a suggestion sent past it, and not while a file is
    // still on its way.
    const carrying = typeof override === "string" ? [] : readyAttached;
    if (!text && carrying.length === 0) return;
    // Sending is a gesture: a voice asked for is armed in it.
    if (speakRef.current) armAudio();
    if (carrying.length > 0 && (attachingNow || attachTooLong)) return;

    let convId = activeId;
    if (!convId) {
      convId = uid();
      const c = { id: convId, title: NEW_CHAT_TITLE, messages: [], created: Date.now(), hostId: assistantHost && assistantHost.id };
      setConvos(prev => [c, ...prev]);
      setActiveId(convId);
    }

    // A recognised command runs and never reaches the model. Anything else that merely STARTS with a
    // slash — a path, a fraction, a typo — is an ordinary message, so nothing a person types is
    // silently swallowed. `resolveCommand` is the strict half of the surface: only an exact name
    // with an argument the command offers counts.
    const command = carrying.length > 0 ? null : resolveCommand(text, commandCatalog);
    if (command) {
      setInput("");
      setCommandMenu({ items: [], active: 0 });
      if (taRef.current) taRef.current.style.height = "auto";
      runCommand(command.command.name, command.argument, convId);
      return;
    }

    // A line typed while the session listens goes into the session, which answers as it does what is said.
    if (voiceSession.mine && typingIn && typeof override !== "string" && carrying.length === 0) {
      setInput("");
      if (taRef.current) taRef.current.style.height = "auto";
      voiceSession.send({ text });
      return;
    }

    const userMsg = { role: "user", content: text, ts: Date.now() };
    if (carrying.length > 0) {
      userMsg.attachments = carrying.map(a => ({ ...a.info, localUrl: a.previewUrl || undefined }));
      // Sent, they are the message's: the composer lets go of them, and the bubble keeps the previews.
      const sent = new Set(carrying.map(a => a.key));
      setAttached(prev => prev.filter(a => !sent.has(a.key) && a.status !== "error"));
    }
    setInput("");
    if (taRef.current) taRef.current.style.height = "auto";

    if (!assistantHost || !assistantUsable || !assistantAuthed) {
      const why = !assistantHost
        ? "No assistant is available right now."
        : !assistantAuthed ? "Sign in to talk to the assistant."
          : standing === "checking" ? "Still connecting to the assistant." : "This assistant is currently unavailable.";
      // Unnamed on purpose: the turn never reached the assistant, so there is no recorded first prompt for
      // it to be named after, and a name invented here would be one no other surface could arrive at.
      setConvos(prev => prev.map(c => (c.id !== convId ? c : {
        ...c, lastActivity: Date.now(),
        messages: [...c.messages, userMsg, { role: "assistant", content: "", error: true, errorText: why }],
      })));
      return;
    }

    // A turn runs on the conversation: the message goes to its inbox with the default delivery, queued for a turn of its
    // own after the running one. It shows as a row above the composer, which can send it to the running turn as a steer
    // instead, until it is delivered.
    if (turnRunningOn(convId)) {
      sendInput(convId, text, carrying.map(a => a.info.id));
      return;
    }

    sendLive(convId, text, userMsg, undefined, carrying.map(a => a.info.id));
  };

  // Sends a message to a conversation a turn runs on. Its answer is `input.held` alone, and what the inbox holds then
  // arrives on the event stream; a turn that ended meanwhile takes it as a turn of its own, and the conversation is read
  // again to show it.
  const sendInput = async (convId, text, attachmentIds, delivery) => {
    const extras = turnExtras ? turnExtras() : null;
    let held = false;
    try {
      await clientFor(assistantHost.id).turn(
        { prompt: text, conversationId: convId, ...extras, delivery: delivery || undefined,
          attachments: attachmentIds && attachmentIds.length ? attachmentIds : undefined },
        { onEvent: (ev) => { if (ev.type === "input.held") held = true; } });
    } catch {
      // The rows above the composer are the inbox's own account; a message that did not reach it is not among them.
    }
    if (!held) setConvos(prev => prev.map(c => (c.id !== convId ? c : { ...c, stale: true })));
  };

  const changeInput = (inputId, delivery) => {
    const hostId = assistantHost && assistantHost.id;
    if (hostId && activeId) clientFor(hostId).changeInput(activeId, inputId, delivery).catch(() => {});
  };

  const cancelInput = (inputId) => {
    const hostId = assistantHost && assistantHost.id;
    if (hostId && activeId) clientFor(hostId).cancelInput(activeId, inputId).catch(() => {});
  };

  // The voice session. Opened by choosing a talking mode or by Talk; every utterance in it goes to the assistant, which
  // says what it became, and the page does what is its own to do: stop what it plays, read the last answer again, say a
  // line, hand a command to the product. A turn the session opens is followed from the event stream like any turn.
  const activeMessagesRef = React.useRef(/** @type {any[]} */ ([]));
  activeMessagesRef.current = active ? active.messages : [];
  const voiceClient = React.useMemo(
    () => (hostSpeech && hostSpeech.hear && assistantHost && assistantUsable && assistantAuthed ? clientFor(assistantHost.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used
    [hostSpeech && hostSpeech.hear, assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);
  // A voice the person talks over lowers (`talkOver.js`).
  const talk = useTalkOver();
  // The words of a turn not yet settled, which the voice bar shows until the turn becomes the person's message.
  const [heardNow, setHeardNow] = React.useState("");
  // The field is the composer's while the session listens.
  const [typingIn, setTypingIn] = React.useState(false);
  // The person is speaking now: the bubble draws back.
  const [personTalking, setPersonTalking] = React.useState(false);
  const sayCount = React.useRef(0);
  const stopPlayback = () => {
    if (spokenRef.current) spokenRef.current.stop();
    readAloud.stop();
  };
  const notice = (label) => {
    const id = activeIdRef.current;
    if (!id) return;
    setConvos(prev => prev.map(c => (c.id !== id ? c : { ...c, messages: [...c.messages, { role: "notice", label, at: Date.now() }] })));
  };
  // A line the assistant has for the person: spoken where the session speaks, else a message in the thread.
  const sayLine = (text) => {
    if (voiceSession.session && voiceSession.session.speak) { readAloud.toggle(-(++sayCount.current), text); return; }
    const id = activeIdRef.current;
    if (!id) return;
    setConvos(prev => prev.map(c => (c.id !== id ? c : { ...c, messages: [...c.messages, voiceLine(text)] })));
  };
  const repeatAnswer = (turnId) => {
    const messages = activeMessagesRef.current;
    const answered = (m) => m.role === "assistant" && !!m.content;
    let at = -1;
    for (let i = messages.length - 1; i >= 0 && at < 0; i--) if (answered(messages[i]) && turnId && messages[i].turnId === turnId) at = i;
    for (let i = messages.length - 1; i >= 0 && at < 0; i--) if (answered(messages[i])) at = i;
    if (at < 0) return;
    readAloud.stop();
    readAloud.toggle(at, messages[at].content);
  };
  const actOnVoice = (outcome) => {
    setHeardNow(outcome.became === "pending" && outcome.heard ? outcome.heard : "");
    // A voice the person's speech put out of the way is stopped, or brought back, by what the speech became.
    talk.outcome(outcome.became);
    if (outcome.became === "stop") stopPlayback();
    else if (outcome.became === "repeat") repeatAnswer(outcome.turnId);
    else if (outcome.became === "command" && outcome.command && onVoiceCommand) onVoiceCommand(outcome.command);
    if (outcome.say) sayLine(outcome.say);
  };
  // What the person said stands in the transcript as their own message when it became one (a turn, a steer, a
  // question or an answer); anything else (a command, a stop) is shown as the words heard, on every surface.
  const showHeard = (outcome) => {
    if (!outcome.heard || ["turn", "steer", "question", "answer"].includes(outcome.became)) return;
    notice("\u201c" + outcome.heard + "\u201d");
  };
  // An utterance the assistant refused, or could not be reached with, is a notice in the conversation, in the words a
  // failed send is shown in.
  const voiceFailed = (e) => notice(refusalWords(e, assistantHost));
  const prepareVoiceConversation = async () => {
    if (activeIdRef.current) return activeIdRef.current;
    const id = uid();
    activeIdRef.current = id;
    setConvos(prev => [{ id, title: NEW_CHAT_TITLE, messages: [], created: Date.now(), hostId: assistantHost && assistantHost.id }, ...prev]);
    setActiveId(id);
    return id;
  };
  const voiceSession = useVoiceSession({
    client: voiceClient, conversationId: activeId, prepare: prepareVoiceConversation,
    onOutcome: actOnVoice, onHeard: showHeard, onFailed: voiceFailed,
    onOnset: () => { talk.onset(); setPersonTalking(true); },
    onSpeechEnd: () => { talk.speechEnd(); setPersonTalking(false); },
  });
  voiceEventRef.current = voiceSession.handleEvent;
  voiceRefreshRef.current = voiceSession.refresh;
  voiceMineRef.current = voiceSession.mine;
  // Muted by voice the microphone stays open, for "unmute"; both ways of muting are drawn the same.
  const { mute: muteSession } = voiceSession;
  const muted = voiceSession.muted !== null;
  React.useEffect(() => {
    if (voiceSession.mine) return;
    muteSession(false);
    setTypingIn(false);
    setHeardNow("");
    setPersonTalking(false);
  }, [voiceSession.mine, muteSession]);

  const micClient = React.useMemo(
    () => (voiceSession.mine && assistantHost ? clientFor(assistantHost.id) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used
    [voiceSession.mine, assistantHost && assistantHost.id]);
  const { state: micState, level: micLevel } = useHandsFree({
    client: micClient,
    enabled: !!micClient && voiceSession.muted !== "press",
    // The microphone holds while a voice plays only where the browser did not cancel the echo: a person talking over
    // a running turn is steering it, and over a voice that plays is getting it out of the way.
    playing: voiceSession.mine && (saying || readAloud.speaking),
    session: voiceSession.mic,
  });

  // The bubble under the header shows while a voice plays and for the whole of a session that speaks, resting until the
  // assistant does. It moves with the voice while one plays.
  const voicePlaying = readAloud.speaking || saying;
  const sessionSpeaks = voiceSession.mine && !!(voiceSession.session && voiceSession.session.speak);
  const presenceActive = voicePlaying || sessionSpeaks;
  const voicePlayingRef = React.useRef(voicePlaying);
  voicePlayingRef.current = voicePlaying;
  const readAloudLevel = readAloud.level;
  const presenceLevel = React.useCallback(
    () => (voicePlayingRef.current ? readAloudLevel() : 0),
    [readAloudLevel]);

  // Whether the session `talkOnOpen` asks for is still to be opened.
  const talkWaits = React.useRef(talkOnOpen);
  // Choosing who talks. A talking mode opens the session at once: the choice is the gesture a browser needs for the
  // microphone and the audio, so the audio context is created and resumed here, in the press.
  const chooseWho = async (next) => {
    talkWaits.current = false;
    setWho(next);
    // The choice is made: the menu is done, and its button may be replaced by the voice bar.
    setOptsOpen(false);
    const loud = assistantTalks(next);
    const ready = loud ? await armAudio() : true;
    setSpeakBlocked(loud && !ready);
    if (!loud && spokenRef.current) spokenRef.current.stop();
    if (!loud) readAloud.stop();
    if (personTalks(next)) {
      const opened = await voiceSession.open({ speak: next === "both-talk" && ready });
      if (!opened) notice("Couldn\u2019t start the voice session.");
    } else if (voiceSession.mine) {
      voiceSession.close();
    }
  };
  // Talk opens the session of a talking mode that is not open.
  const talkNow = async () => {
    talkWaits.current = false;
    const loud = who === "both-talk";
    const ready = loud ? await armAudio() : true;
    setSpeakBlocked(loud && !ready);
    const opened = await voiceSession.open({ speak: loud && ready });
    if (!opened) notice("Couldn\u2019t start the voice session.");
  };
  // A window opened in order to talk opens the session itself, once the assistant is known to hear and speak. A browser that
  // wants a press first leaves the audio waiting for it: Talk stands in the composer, and pressing it takes this one's place.
  const canTalk = talkOnOpen && voiceSession.offered && canReadAloud;
  React.useEffect(() => {
    if (!canTalk || !talkWaits.current) return;
    setWho("both-talk");
    armAudio().then(async (ready) => {
      if (!ready || !talkWaits.current) return;
      talkWaits.current = false;
      if (!(await voiceSession.open({ speak: true }))) notice("Couldn\u2019t start the voice session.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked once, when the assistant can hear and speak
  }, [canTalk]);
  const toggleMute = () => {
    setHeardNow("");
    setPersonTalking(false);
    muteSession(!muted);
  };
  const voiceState = muted ? "Muted"
    : micState === "denied" ? "Microphone blocked"
      : micState === "unavailable" ? "Microphone unavailable"
        : micState === "starting" ? "Starting" : "Listening";

  const stop = () => {
    // The sound stops with the turn. A stop that left the queued sentences playing would go on reading
    // out an answer the person just asked it to abandon.
    if (spokenRef.current) spokenRef.current.stop();
    const hostId = assistantHost && assistantHost.id;
    // The turn this surface is waiting on, else the one running on the conversation from another surface.
    const running = openTurns.find(t => t.conversationId === activeId && t.state === "running");
    const turnId = (liveTurn && liveTurn.conversationId === activeId ? liveTurn.turnId : null)
      || (running ? running.turnId : null);
    if (hostId && turnId) clientFor(hostId).stopTurn(turnId).catch(() => {});
    else if (abortRef.current) abortRef.current.abort();
  };

  // A turn is the CONVERSATION's, so it runs on the open conversation whether or not this surface is the one that
  // asked for it, and what is sent meanwhile goes to its inbox.
  const openHere = openTurns.filter(t => t.conversationId === activeId);
  const turnRunning = busy || openHere.length > 0 || !!(liveTurn && liveTurn.conversationId === activeId);
  function turnRunningOn(convId) {
    return convId === activeId ? turnRunning
      : openTurns.some(t => t.conversationId === convId) || !!(liveTurn && liveTurn.conversationId === convId);
  }
  // The assistant's todo list: the newest `todowrite` result in the conversation, live or loaded.
  const todoList = React.useMemo(() => (active ? currentTodos(active.messages) : null), [active && active.messages]);
  // What a conversation's inbox holds, as the chat lists it: messages for the running turn, or for turns of their own after
  // it. A report that waits for the conversation's other sub-agents is no message to the person; its sub-agent's card
  // says it waits.
  const inboxOf = (id) => inputsListed(inboxes[id] || [],
    subagentsBy[id] ? subagentsBy[id].some(subagentRuns) : ((convos.find(c => c.id === id) || {}).subagentsWorking || 0) > 0);
  const inboxHere = activeId ? inboxOf(activeId) : [];

  // What a conversation is doing, as the lists say it: an ask waiting on the person first, since it is the one thing
  // that needs them; then a turn running there; messages its inbox holds; an answer that finished unseen; a last turn
  // that ended badly.
  /** @param {string} id @returns {import("./types.js").ConversationStatus | null} */
  const statusOf = (id) => {
    const held = inboxOf(id).length;
    // A sub-agent's row says what its card says; a parent's counts the sub-agents that work or wait, and is marked while
    // one has an ask waiting.
    const sub = subagentStatus(convos.find(c => c.id === id) || {});
    if (asking[id] && asking[id].length) return { kind: "asks", words: "Waiting on you" };
    if (forming[id] && forming[id].length) return { kind: "form", words: "Waiting for your answer" };
    if (sub && sub.kind === "asks") return sub;
    if (turnRunningOn(id)) {
      const alone = openTurns.some(t => t.conversationId === id && t.state === "running" && t.unattended);
      const kids = sub && !convos.find(c => c.id === id)?.subagent ? sub.words.slice("Working".length) : "";
      return { kind: "working", words: (alone ? "On its own" : "Working") + kids + (held ? " \u00b7 " + held + " waiting" : "") };
    }
    if (held) return { kind: "waiting", words: held + " waiting" };
    if (sub) return sub;
    if (unread[id]) return { kind: "new", words: "New answer" };
    if (endedBadly[id]) return { kind: "bad", words: endedBadly[id] === "interrupted" ? "Cut off" : "Failed" };
    return null;
  };

  // Whether the run working on the open conversation is one nobody started: a message sent meanwhile waits for it.
  const runUnattended = turnRunning && (openHere.some(t => t.state === "running" && t.unattended)
    || !!(active && active.messages.some(m => m.live && m.role === "assistant" && m.unattended)));

  // What may be done with a message the inbox holds, from the drawer and from under its bubble.
  const heldInbox = {
    inputs: inboxHere,
    unattended: runUnattended,
    onSendNow: hostClient && typeof hostClient.changeInput === "function" ? (inputId) => changeInput(inputId, "steer") : undefined,
    onWait: (inputId) => changeInput(inputId, "queue"),
    onCancel: cancelInput,
  };

  // ===== Fork, Edit and Retry =====
  // Edit and Retry take this conversation back to a message and send it again: the rewind and the turn are one
  // request (`rewindThrough`), and what came after the message is hidden at once and kept by the assistant. Fork starts
  // a new conversation that holds what came before the message, or through an answer, and sends nothing
  // (`POST /conversations/{id}/branches`). Offered where the conversation may have them (`branchable`); a transcript
  // under review never gets here.
  const actionClient = assistantHost && assistantUsable && assistantAuthed ? clientFor(assistantHost.id) : null;
  const canRewind = !!(actionClient && active && (!branchable || branchable(active)));
  // A sub-agent's conversation has no Fork: a fork of it would have no parent to report to.
  const canFork = canRewind && typeof actionClient.branchConversation === "function" && !active.subagent;
  const rowsShown = !(active && branchable && !branchable(active));
  // The message being edited, by its place among the person's messages: the transcript is rebuilt from
  // the assistant's record on a re-read, which moves entries between messages and leaves their order.
  // `{ convId, ordinal }`, or null.
  const [editing, setEditing] = React.useState(null);
  // The composer's text and files as they stood when editing began, put back when it stops.
  const draftAside = React.useRef(null);
  // The send waiting on the warning: `{ convId, ordinal, text, attachments, retry }`, or null.
  const [rewindAsk, setRewindAsk] = React.useState(null);
  const userAt = (messages, ordinal) => {
    let n = -1;
    for (let i = 0; i < messages.length; i++) if (messages[i].role === "user" && ++n === ordinal) return i;
    return -1;
  };
  const ordinalOf = (messages, index) => messages.slice(0, index).filter(m => m.role === "user").length;
  const editingIndex = editing && active && active.id === editing.convId ? userAt(active.messages, editing.ordinal) : -1;

  // Files added to the composer while editing are the edit's own: stopping drops them, and sending
  // keeps them (`sent`), since the message in the transcript shows their previews.
  const dropAdded = () => attachedRef.current.forEach(a => {
    if (a.edited) return;
    a.ctrl.abort();
    if (a.previewUrl) URL.revokeObjectURL(a.previewUrl);
  });
  const stopEditing = (sent = false) => {
    if (!editing) return;
    if (!sent) dropAdded();
    const aside = draftAside.current;
    draftAside.current = null;
    setEditing(null);
    setInput(aside ? aside.input : "");
    setAttached(aside ? aside.attached : []);
    setTimeout(() => { if (taRef.current) taRef.current.style.height = "auto"; }, 0);
  };
  // Leaving the conversation leaves the edit.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fires on the switch only; stopEditing reads the edit it is called with
  React.useEffect(() => { if (editing && editing.convId !== activeId) stopEditing(); }, [activeId]);

  // A message's words and files put in the composer: its transcript when it was spoken.
  const putInComposer = (msg) => {
    setAttached((msg.attachments || []).filter(a => a.id).map(a => ({
      key: uid(), name: a.name, kind: a.kind, previewUrl: null, status: "ready", progress: 1, info: a,
      ctrl: new AbortController(), edited: true,
    })));
    draft(msg.content || "");
  };

  const startEdit = (index) => {
    const msg = active && active.messages[index];
    if (!canRewind || !msg || msg.role !== "user") return;
    // A draft is set aside once: editing another message replaces the edit, not the draft.
    if (!editing) draftAside.current = { input, attached: attachedRef.current };
    else dropAdded();
    setEditing({ convId: active.id, ordinal: ordinalOf(active.messages, index) });
    putInComposer(msg);
  };

  // What still holds after the message at `at`, as the conversation's lists stand now.
  const holdsFor = (convo, at) => holdsAfter(convo.messages, at, { monitors: monitorHandle, subagents: subagentHandle });

  // Sends the message at `ordinal` again with the words and files given, the conversation taken back to it. The
  // warning stands in the way only when something after the message still holds or an answer is running.
  const askRewind = (ordinal, text, attachments, retry) => {
    if (!canRewind) return;
    const ask = { convId: activeId, ordinal, text, attachments, retry };
    const at = userAt(active.messages, ordinal);
    if (at >= 0 && holdsFor(active, at).length === 0 && !turnRunning) { confirmRewind(ask); return; }
    setRewindAsk(ask);
  };
  const sendEdited = () => {
    if (!editing || !canSend) return;
    askRewind(editing.ordinal, input.trim(), readyAttached.map(a => ({ ...a.info, localUrl: a.previewUrl || undefined })), false);
  };
  const readAnswerAloud = (index) => {
    const msg = active && active.messages[index];
    if (msg && msg.content) readAloud.toggle(index, msg.content);
  };
  const retry = (answerIndex) => {
    const at = askedBy(active.messages, answerIndex);
    const asked = at >= 0 ? active.messages[at] : null;
    if (!asked) return;
    askRewind(ordinalOf(active.messages, at), asked.content || "", (asked.attachments || []).filter(a => a.id), true);
  };

  // Stops the turn running on the open conversation the way the composer's Stop does, and waits for
  // this surface's own request for it to end, so the new turn does not share its bookkeeping.
  const stopForRewind = async () => {
    const own = abortRef.current;
    const ended = own ? new Promise((resolve) => { turnSettledRef.current.push(() => resolve(undefined)); }) : null;
    stop();
    if (own) { own.abort(); await ended; }
  };

  const confirmRewind = async (ask) => {
    const from = convosRef.current.find(c => c.id === ask.convId);
    const at = from ? userAt(from.messages, ask.ordinal) : -1;
    if (!assistantHost || at < 0) return { refusal: "That message is no longer in this chat." };
    // Where the conversation is taken back to is decided before anything stops: the last recorded turn before the message.
    const through = rewindCut(from.messages, at);
    const keep = from.messages.slice(0, at);
    if (turnRunningOn(from.id)) await stopForRewind();
    stopEditing(true);
    // Only a message that differs from the one it replaces is marked Edited, as the assistant marks it.
    const was = from.messages[at];
    const ids = (list) => (list || []).map(a => a.id).join(",");
    const changed = ask.text !== (was.content || "") || ids(ask.attachments) !== ids((was.attachments || []).filter(a => a.id));
    sendLive(from.id, ask.text, { role: "user", content: ask.text, ts: Date.now(), ...(changed ? { edited: true } : {}),
      ...(ask.attachments.length ? { attachments: ask.attachments } : {}) },
      undefined, ask.attachments.map(a => a.id), undefined, { through, keep });
    return undefined;
  };

  // A new conversation from the message at `index`, holding what came before it and the message in its composer,
  // or from the answer there, holding everything through it with the composer left as it was. Nothing is sent.
  const fork = async (index) => {
    const from = active;
    const msg = from && from.messages[index];
    if (!canFork || !msg) return;
    const hostId = assistantHost.id;
    const through = msg.role === "user" ? branchCut(from.messages, index) : msg.turnId;
    let made;
    try {
      const info = await actionClient.branchConversation(from.id, through === undefined ? {} : { throughRecordId: through });
      const adopted = adoptServerConversation(info, hostId);
      const data = await actionClient.conversation(adopted.id);
      made = {
        ...adopted, loaded: true, stale: false,
        think: !!(data && data.think),
        branchedFrom: (data && data.branchedFrom) || adopted.branchedFrom,
        messages: scaffoldConversation(data, profile),
      };
    } catch (e) {
      const why = (e && e.userMessage) || "The new chat couldn\u2019t be started.";
      setConvos(prev => prev.map(c => (c.id !== from.id ? c : { ...c, messages: [...c.messages, { role: "notice", label: why, at: Date.now() }] })));
      return;
    }
    stopEditing();
    setConvos(prev => [made, ...prev.filter(c => c.id !== made.id)]);
    setActiveId(made.id);
    if (msg.role === "user") putInComposer(msg);
  };

  // Run one command at the assistant and render what it answered. The assistant performs every command it
  // lists, so there is no client-side branch on WHAT a command does — only on what its result
  // carries. A failure is shown in the transcript rather than swallowed: the person typed something
  // deliberate and is owed an answer either way.
  const runCommand = React.useCallback(async (name, argument, convId) => {
    const hostId = assistantHost && assistantHost.id;
    if (!hostId || !convId) return;

    const say = (msg) => setConvos(prev => prev.map(c =>
      c.id !== convId ? c : { ...c, messages: [...c.messages, msg] }));

    let result;
    try {
      result = await clientFor(hostId).runCommand(name, { conversationId: convId, argument });
    } catch (err) {
      say({
        role: "assistant",
        error: true,
        content: "",
        errorText: (err && err.userMessage) || "That command didn’t run — try again.",
      });
      return;
    }

    // A switch answers the state it now stands at — which is what lands, not what was asked for.
    if (typeof result.state === "boolean" && name === "think") {
      if (!agentEventRef.current({ type: "conversation.switches", conversationId: convId, think: result.state })) applySwitch(convId, "thinking", result.state);
      return;
    }

    if (result.commands) { say({ role: "commandHelp", commands: result.commands, label: result.message }); return; }
    if (result.tools)    { say({ role: "commandTools", tools: result.tools, label: result.message }); return; }

    // A command that moved the conversation says so by naming the one that now stands — `/new` is the
    // live case. The assistant decides which conversation that is (it takes up an offered id only while it
    // holds nothing), so the surface follows it there rather than reporting into the chat left behind.
    if (typeof result.conversationId === "string" && result.conversationId && result.conversationId !== convId) {
      // Named by the assistant, which answers with the whole row. A title composed here would be this
      // surface's word for a conversation every other surface reads a name for.
      const started = result.conversation
        ? adoptServerConversation(result.conversation, hostId)
        : { id: result.conversationId, title: NEW_CHAT_TITLE, messages: [], created: Date.now(), hostId };
      setConvos(prev => [started, ...prev.filter(c => c.id !== started.id)]);
      setActiveId(started.id);
      setInput("");
      if (taRef.current) taRef.current.focus();
      return;
    }

    // A command that says nothing here is answered by what it did, such as a turn of its own.
    if (!result.message) return;

    // What any other command answered. Compacting is the one that summarizes the conversation, so it
    // is the one that reads as that event; the rest are the command's own words.
    say(name === "compact"
      ? { role: "checkpoint", label: result.message, at: Date.now() }
      : { role: "assistant", content: result.message || "", ts: Date.now(), commandReply: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, applySwitch]);

  // The composer's switch is the same command the popover offers, so a click and a typed
  // `/think on` travel one path and cannot disagree about what the conversation is set to.
  const toggleThinking = () => runCommand("think", thinkOn ? "off" : "on", activeId);

  const compactActive = React.useCallback(async () => {
    if (!assistantHost || !activeId) return { compacted: false };
    const convId = activeId;
    const res = await clientFor(assistantHost.id).compact(convId);
    const compacted = !!(res && res.compacted);
    const n = res && typeof res.messagesCompacted === "number" ? res.messagesCompacted : 0;
    if (compacted) {
      const label = "Conversation compacted to save context"
        + (n ? " \u00b7 " + n + " message" + (n === 1 ? "" : "s") : "");
      setConvos(prev => prev.map(c => c.id === convId
        ? { ...c, messages: [...c.messages, { role: "checkpoint", label, at: Date.now() }] }
        : c));
    }
    return { compacted, messagesCompacted: n };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, activeId]);

  // Words put in the composer for the person to finish: a suggestion picked, a block's prompt, a seed.
  const draft = (text) => {
    setInput(text);
    setTimeout(() => {
      const ta = taRef.current;
      if (ta) { ta.focus(); ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 200) + "px"; }
    }, 0);
  };

  React.useEffect(() => {
    if (!seed || !seed.prompt) return;
    draft(seed.prompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fire once per seed via seed.nonce; seed.prompt is read fresh at that edge
  }, [seed && seed.nonce]);

  // Confirm a proposed action by handing its token back to the assistant that proposed it. The
  // assistant performs every kind itself, watches the ones with a postcondition until they reach it,
  // and answers a verdict. There is no second execution path, so one proposed action has one way to
  // happen, one authority gate, and one outcome shape.
  // A decision the assistant refused because it was already taken, or the handle is no longer held: how it ended is in
  // the conversation's own record, which is read again.
  const settledElsewhere = (refusal) => refusal === "confirmation-handled" || refusal === "confirmation-unknown";
  const markBehind = (convId) => setConvos(prev => prev.map(c => (c.id === convId ? { ...c, stale: true } : c)));

  const runLiveCommand = (card) => {
    const proposal = profile.proposal(card);
    if (!proposal.runnable) return;
    // The name is for the copy only — the assistant resolves the target from the token it issued,
    // never from anything sent back here.
    const hostId = (assistantHost && assistantHost.id) || null;
    const serverName = proposal.targetName;
    const meta = proposal.meta;
    const verifyId = uid();
    setMessages(msgs => {
      const marked = msgs.map(m =>
        (m.role === "command" && m.cmdId === card.cmdId && m.state === "proposed")
          ? { ...m, state: "confirmed" } : m);
      return [...marked, { role: "verify", id: verifyId, cmdId: card.cmdId, action: { label: meta.label, verb: card.verb, serverName }, state: "pending" }];
    });
    const resolveVerify = (result) =>
      setMessages(msgs => msgs.map(m => (m.role === "verify" && m.id === verifyId) ? { ...m, state: "done", result, progress: null, at: Date.now() } : m));
    // The assistant's progress steps drive a live sub-label under the spinner, so a slow action
    // reads as advancing.
    const onProgress = (evt) =>
      setMessages(msgs => msgs.map(m =>
        (m.role === "verify" && m.id === verifyId) ? { ...m, progress: (evt && evt.label) || null } : m));

    // The token is what authorizes and addresses the action; without it there is nothing to confirm.
    if (!hostId || !card.token) {
      resolveVerify({ ok: false, headline: "This action has expired \u2014 ask the assistant to propose it again.", lines: [] });
      return;
    }
    clientFor(hostId).confirm({ token: card.token, conversationId: card.conversationId || activeId }, { onProgress }).then(
      resp => resolveVerify(profile.verdict(card, serverName, resp)),
      err => {
        const expired = err && err.code === 401;
        const noRoute = err && err.code === "ENOROUTE";
        const refusal = err && err.envCode;
        // The action lapsed before anyone decided: the card says so, and nothing ran.
        if (refusal === "confirmation-expired") {
          setMessages(msgs => msgs
            .filter(m => !(m.role === "verify" && m.id === verifyId))
            .map(m => (m.role === "command" && m.cmdId === card.cmdId ? { ...m, state: "expired" } : m)));
          return;
        }
        // Refusals the assistant words for the person: decided elsewhere, waiting on somebody else, gone. One decided
        // elsewhere or no longer held is read again, so the card is drawn as the conversation's record has it.
        if (refusal === "confirmation-handled" || refusal === "confirmation-unknown" || refusal === "confirmation-foreign" || refusal === "forbidden") {
          resolveVerify({ ok: false, tone: "warn", headline: err.userMessage || "That can\u2019t be run from here.", lines: [] });
          if (settledElsewhere(refusal)) markBehind(card.conversationId || activeId);
          return;
        }
        resolveVerify(expired
          ? { ok: false, headline: "The assistant session expired \u2014 sign in again to run commands.", lines: [] }
          : noRoute
            ? { ok: false, headline: "The assistant has no address this browser can reach.", lines: [] }
            : { ok: false, headline: "Couldn\u2019t run " + meta.label.toLowerCase() + " \u2014 " + ((err && err.userMessage) || "the command failed."), lines: [] });
      });
  };

  // Decline a proposed action: it can never run, and the card says so. A refusal (it was decided
  // elsewhere, or lapsed) is the assistant's sentence, shown on the card that is still standing.
  const declineLiveCommand = (card) => {
    const hostId = (assistantHost && assistantHost.id) || null;
    const patch = (fields) => setMessages(msgs =>
      msgs.map(m => (m.role === "command" && m.cmdId === card.cmdId ? { ...m, ...fields } : m)));
    if (!hostId || !card.token) { patch({ state: "expired" }); return; }
    clientFor(hostId).confirm({ token: card.token, decision: "decline", conversationId: card.conversationId || activeId }).then(
      () => patch({ state: "declined", error: null }),
      err => {
        const refusal = err && err.envCode;
        if (refusal === "confirmation-expired") patch({ state: "expired", error: null });
        else {
          patch({ error: (err && err.userMessage) || "That didn’t go through." });
          if (settledElsewhere(refusal)) markBehind(activeId);
        }
      });
  };

  // Keep or undo a change or an edit: the decision goes back with its handle and the conversation that
  // holds it (an entry a branch inherits is held by the original), by
  // which the assistant finds it however long ago it was made, and the entry says how it ended,
  // `failed` with the reason included. An undo streams its steps under the spinner. A refusal leaves
  // it undecided with the reason. Each patch lands on the conversation the entry is in, whichever is
  // open when the answer comes. Resolves to where it stands after.
  const decideChange = (card, decision) => {
    const convId = activeId;
    const hostId = (assistantHost && assistantHost.id) || null;
    const patch = (fields) => setConvos(prev => prev.map(c => c.id !== convId ? c : {
      ...c,
      messages: c.messages.map(m => (m.role === "command" && m.cmdId === card.cmdId ? { ...m, ...fields } : m)),
    }));
    if (!hostId || !card.token) { patch({ error: "This can’t be decided here." }); return Promise.resolve("proposed"); }
    patch({ state: "deciding", decision, progress: null, error: null });
    const onProgress = (evt) => patch({ progress: (evt && evt.label) || null });
    return clientFor(hostId).confirm({ token: card.token, decision, conversationId: card.conversationId || convId }, { onProgress }).then(
      resp => {
        const status = resp && resp.status;
        const state = status === "kept" || status === "undone" || status === "failed" ? status : "failed";
        patch({ state, outcome: (resp && resp.text) || null, progress: null, error: null, at: Date.now() });
        return state;
      },
      err => {
        patch({ state: "proposed", progress: null, error: (err && err.userMessage) || "That didn’t go through." });
        // Decided on another surface, or no longer held: the conversation's record says how it ended, so it is read
        // again and the card is drawn as decided, with the assistant's sentence on it until then.
        if (settledElsewhere(err && err.envCode)) markBehind(convId);
        return "proposed";
      });
  };
  const keepChange = (card) => decideChange(card, "keep");
  const undoChange = (card) => decideChange(card, "undo");
  // What a change is called: the product's title for the action, else what the tool said it did.
  const changeView = (m) => {
    const p = profile.proposal(m);
    const named = p.title || m.summary || ((p.meta && p.meta.label ? p.meta.label + " " : "") + (p.target || "")).trim();
    return { msg: m, title: asTitle(named), marks: [m.subject, m.target, p.targetName].filter(Boolean) };
  };
  // What the warning names for something that still holds.
  const holdTitle = (h) => (h.kind === "monitor" ? "Monitor \u201c" + h.item.description + "\u201d"
    : h.kind === "subagent" ? "Sub-agent " + h.item.description
      : changeView(h.msg).title);
  const [changesOpen, setChangesOpen] = React.useState(false);
  const [changesAt, setChangesAt] = React.useState(null);
  // The composer's Rules here button opened the drawer at the rules, which stand there until it closes.
  const [rulesAsked, setRulesAsked] = React.useState(false);
  const openChangesAt = (m) => { setChangesAt(m.cmdId); setRulesAsked(false); setChangesOpen(true); };
  const openRules = () => { setChangesAt(null); setRulesAsked(true); setChangesOpen(true); };
  const onDockOpenChange = React.useCallback((open) => {
    setChangesOpen(open);
    if (!open) setRulesAsked(false);
  }, []);

  // Why a rule's last change did not go through, by permission, in the open conversation.
  const [ruleFailed, setRuleFailed] = React.useState(/** @type {Record<string, string>} */ ({}));
  React.useEffect(() => { setRuleFailed({}); setRulesAsked(false); }, [activeId]);
  // A rule applies as it is switched; a change that does not go through puts the switch back and says so in its row.
  const setRule = (permission, allowed) => {
    const convId = activeId;
    if (!convId || !offersRules) return;
    const put = (to) => setRulesBy(prev => ({
      ...prev, [convId]: (prev[convId] || []).map(r => (r.permission === permission ? { ...r, allowed: to } : r)),
    }));
    const was = (rulesBy[convId] || []).find(r => r.permission === permission);
    put(allowed);
    setRuleFailed(prev => { const { [permission]: _, ...rest } = prev; return rest; });
    liveClient.setConversationRule(convId, permission, allowed)
      .then(rules => {
        setRulesBy(prev => ({ ...prev, [convId]: rules }));
        // The change stands among the turns as a quiet line, as the conversation's history will state it.
        if (!was || was.allowed === allowed) return;
        const line = { role: "rule", permission, title: was.title || "", allowed, at: Date.now() };
        // A turn being drawn keeps the end of the transcript: the line goes before it.
        setConvos(prev => prev.map(c => {
          if (c.id !== convId) return c;
          const live = c.messages.findIndex(m => m.live);
          return { ...c, messages: live < 0 ? [...c.messages, line] : [...c.messages.slice(0, live), line, ...c.messages.slice(live)] };
        }));
      })
      .catch((e) => {
        put(!allowed);
        const why = e && e.userMessage ? e.userMessage : null;
        setRuleFailed(prev => ({ ...prev, [permission]: "Not changed" + (why ? ": " + why : "") }));
      });
  };
  const rulesHere = activeId && offersRules && rulesBy[activeId]?.length ? rulesBy[activeId] : null;
  const dockRules = rulesHere ? { rules: rulesHere, onSet: setRule, failed: ruleFailed, asked: rulesAsked } : undefined;

  // Send the person's answers to the questions just asked, as the next turn of the conversation.
  // Goes on with the last answer: a cut-off one continues as a turn with no prompt of the person's, an unfinished one
  // resumes as the same turn. Nothing is drawn as the person's message, because they said nothing.
  const goOn = (kind) => () => {
    if (!activeId || !assistantHost || !assistantUsable || busy) return;
    sendLive(activeId, "", null, undefined, undefined, kind);
  };
  const continueTurn = goOn("continue");
  const resumeTurn = goOn("resume");

  const answerQuestions = (_msg, answers) => {
    if (!activeId || !assistantHost || !assistantUsable) return;
    sendLive(activeId, "", { role: "user", content: answersText(answers), ts: Date.now() }, answers);
  };

  // The person's answer to an ask: the call goes on, or the model reads the rejection. The ask's own turn
  // is the one its event named, else the turn running on the conversation.
  const replyAsk = (msg, reply, message) => {
    const unsent = (why) => Promise.reject(Object.assign(new Error(why), { userMessage: why }));
    if (!assistantHost || !assistantUsable) return unsent(sentence(titleOf(assistantHost)) + " isn\u2019t answering right now.");
    const running = openTurns.find(t => t.conversationId === activeId && t.state === "running");
    const turnId = msg.waitsIn
      || (liveTurnRef.current && liveTurnRef.current.conversationId === activeId ? liveTurnRef.current.turnId : null)
      || (running ? running.turnId : null)
      || ownTurnIdRef.current;
    if (!turnId) return unsent("The turn this ask waited in has ended.");
    const convId = activeId;
    const settle = (as, said) => setConvos(prev => prev.map(c => c.id !== convId ? c : { ...c, messages: settleAsk(c.messages, msg.requestId, as, said) }));
    return clientFor(assistantHost.id).reply(turnId, msg.requestId, { reply, message: message || null }).then(
      () => settle(reply, message),
      (e) => {
        // The ask is no longer there to answer: it was answered on another surface, or its turn is gone. The card
        // says so instead of offering buttons that cannot work.
        if (e && (e.envCode === "permission-unknown" || e.envCode === "permission-replied")) { settle("elsewhere"); return; }
        throw e;
      });
  };

  // The person's answer to a form an agent asks for: its values, or none. A page is answered as it is opened, and its form
  // stands until the agent says that what is done there is done.
  const answerForm = (msg, answer) => {
    const convId = activeId;
    return liveClient.answerForm(convId, msg.requestId, answer).then(() => setConvos(prev => prev.map(c => c.id !== convId ? c : {
      ...c, messages: settleForm(c.messages, msg.requestId, msg.url && answer.action === "accept" ? "opened" : answer.action, answer.content),
    })));
  };
  const offersForms = !!(liveClient && typeof liveClient.answerForm === "function");
  const [formAsked, setFormAsked] = React.useState(/** @type {{ requestId: string, nonce: number } | null} */ (null));
  const formsHere = offersForms && active ? active.messages.filter(m => m.role === "form" && (m.state === "open" || m.state === "opened")) : [];
  const dockForms = {
    waiting: formsHere,
    onShow: (msg) => { setChangesOpen(false); setFormAsked(prev => ({ requestId: msg.requestId, nonce: (prev ? prev.nonce : 0) + 1 })); },
  };

  // What a product's renderers may do to the conversation.
  const api = {
    run: runLiveCommand,
    setMessages,
    client: () => (assistantHost ? clientFor(assistantHost.id) : null),
  };
  // A transcript under review offers nothing to act on: every actionable affordance a live chat would
  // offer is absent rather than present-and-inert.
  const reviewApi = { readOnly: true, run: null, setMessages: () => {}, client: api.client };
  const renderOwnEntry = renderEntry ? (m, i) => renderEntry(m, i, api) : undefined;
  const renderOwnCards = renderCards ? (m) => renderCards(m, api) : undefined;
  // A call's card is the product's card for its structured result, given what the profile made of it.
  const callCard = (which) => (renderCallCard ? (row) => {
    if (!isProductResult(row.tool, row.card)) return null;
    const card = profile.adaptCard(row.card);
    return card ? renderCallCard(card, which) : null;
  } : undefined);
  const renderOwnCallCard = callCard(api);
  const renderCommand = (m, i) => {
    if (isChange(m)) {
      const v = changeView(m);
      return <ChatChange key={i} msg={m} title={v.title} marks={v.marks} onOpen={openChangesAt} />;
    }
    const p = profile.proposal(m);
    // Declining is a decision the confirm channel takes; a client whose assistant does not take one
    // leaves it off, because its confirm route would read the same request as a confirmation.
    const declines = assistantHost && clientFor(assistantHost.id).declines === true;
    return <ChatCommand key={i} msg={m} onRun={runLiveCommand} onDecline={declines ? declineLiveCommand : undefined}
      meta={p.meta} target={p.target} title={p.title} runnable={p.runnable} unavailable={p.unavailable}
      body={p.body} sub={p.sub} declineLabel={p.declineLabel} />;
  };
  // A proposal in someone else's transcript is shown as it stood, and confirming it does nothing.
  const renderReviewCommand = (m, i) => {
    if (isChange(m)) {
      const v = changeView(m);
      return <ChatChange key={i} msg={m} title={v.title} marks={v.marks} />;
    }
    const p = profile.proposal(m);
    return <ChatCommand key={i} msg={m} onRun={() => {}} meta={p.meta} target={p.target} title={p.title}
      runnable={p.runnable} unavailable={p.unavailable} body={p.body} sub={p.sub} declineLabel={p.declineLabel} />;
  };


  // The completion list, derived from the text on every keystroke rather than held open as a mode —
  // so a backspace walks back out of it and Escape needs nothing to reset. `dismissed` is the one
  // piece of state, because Escape has to survive the next keystroke or the list springs back.
  const [commandMenu, setCommandMenu] = React.useState({ items: [], active: 0 });
  const [menuDismissed, setMenuDismissed] = React.useState(false);
  const composerRef = React.useRef(null);
  // Where the textarea takes or loses focus, the page's typing state follows it; a button pressed
  // inside the composer is not writing. A host that moves the chat's node between containers takes the
  // focus away without an event React (or, in some browsers, the document) delivers, so while typing
  // the focus is also checked on a short interval and typing never outlives it.
  React.useEffect(() => {
    if (!asPage) return undefined;
    const inComposer = (t) => t instanceof HTMLTextAreaElement && !!composerRef.current?.contains(t);
    let waiting = false;
    const release = () => {
      if (!pressingRef.current) { setTyping(false); return; }
      // A press elsewhere is what usually takes the focus, and the tab bar coming back would move what it is
      // pressing before it lets go: the page leaves typing once the press is over, and its click has landed.
      if (waiting) return;
      waiting = true;
      const done = () => {
        document.removeEventListener("pointerup", done, true);
        document.removeEventListener("pointercancel", done, true);
        waiting = false;
        setTimeout(() => { if (!inComposer(document.activeElement)) setTyping(false); }, 0);
      };
      document.addEventListener("pointerup", done, true);
      document.addEventListener("pointercancel", done, true);
    };
    const onIn = (e) => { if (inComposer(e.target)) setTyping(true); };
    const onOut = (e) => { if (inComposer(e.target)) release(); };
    document.addEventListener("focusin", onIn, true);
    document.addEventListener("focusout", onOut, true);
    const watch = setInterval(() => {
      if (typingRef.current && !inComposer(document.activeElement)) release();
    }, 200);
    return () => {
      document.removeEventListener("focusin", onIn, true);
      document.removeEventListener("focusout", onOut, true);
      clearInterval(watch);
      setTyping(false);
    };
  }, [asPage]);


  const refreshMenu = React.useCallback((text, dismissed) => {
    const items = dismissed ? [] : suggestFor(text, commandCatalog);
    setCommandMenu(prev => ({
      items,
      // Hold the highlight where it was while the list only narrows, so typing another letter does
      // not silently move which command Enter would run.
      active: Math.min(prev.active, Math.max(0, items.length - 1)),
    }));
  }, [commandCatalog]);

  // Put a completion into the composer. A command that still wants a value lands with a trailing
  // space and re-opens on its values; one that is ready to run just sits there for Enter.
  // A command offered from the transcript (the /help card's Use) lands in the composer to be
  // finished and sent, with its values listed when it takes one.
  const offerCommand = (name) => {
    const text = "/" + name + " ";
    setInput(text);
    setMenuDismissed(false);
    refreshMenu(text, false);
    if (taRef.current) taRef.current.focus();
  };

  const applyCompletion = (item) => {
    setInput(item.insert);
    setMenuDismissed(false);
    refreshMenu(item.insert, false);
    if (taRef.current) taRef.current.focus();
  };

  const onKeyDown = (e) => {
    const items = commandMenu.items;
    if (items.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;
        setCommandMenu(prev => ({
          ...prev,
          active: (prev.active + delta + prev.items.length) % prev.items.length,
        }));
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuDismissed(true);
        setCommandMenu({ items: [], active: 0 });
        return;
      }
      if (e.key === "Tab") {
        e.preventDefault();
        applyCompletion(items[commandMenu.active] || items[0]);
        return;
      }
      // Enter takes the highlighted row. A row that fully specifies a command (`/think on`) RUNS —
      // there is nothing left to decide, and making someone press Enter twice to confirm a choice
      // already under the cursor is friction with no question behind it. A row that still owes a
      // value (`/think`) completes instead, opening its values. Either way Enter never runs a
      // command while ignoring what is highlighted, which is the bug this shape exists to avoid.
      if (e.key === "Enter" && !e.shiftKey) {
        const picked = items[commandMenu.active] || items[0];
        if (picked && picked.insert !== input) {
          e.preventDefault();
          if (picked.runnable) send(picked.insert);
          else applyCompletion(picked);
          return;
        }
      }
    }
    if (e.key === "Escape" && editing) { e.preventDefault(); stopEditing(); return; }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const onInputChange = (e) => {
    const value = e.target.value;
    setInput(value);
    // A composer emptied back out re-arms the list, so dismissing one slash does not mute the next.
    const stillDismissed = menuDismissed && value.startsWith("/");
    if (menuDismissed !== stillDismissed) setMenuDismissed(stillDismissed);
    refreshMenu(value, stillDismissed);

    const ta = e.target;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
  };

  // A fresh greeting per conversation — drawn once and held, so a re-render (typing,
  // a store tick) never swaps the wording out from under the reader.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- activeId is the POINT: it re-rolls the greeting per conversation, not a value read inside.
  const greeting = React.useMemo(() => pickGreeting(), [activeId]);

  // What every block in the frame is given, through `useChat()` and as a slot function's argument.
  /** @type {import("./types.js").ChatHandle} */
  const chat = {
    layout: asPage ? "page" : "panel",
    empty: !active || active.messages.length === 0,
    usable: assistantUsable,
    assistant: assistantHost || null,
    input,
    greeting, noAssistant, suggestions,
    conversations: convos, activeId,
    ask: (text) => { if (assistantUsable) send(text); },
    draft,
    newChat: () => newChat(),
    open: pickChat,
    client: () => (assistantHost ? clientFor(assistantHost.id) : null),
  };
  // Words handed over to be sent: sent once as the first message of a new conversation, as soon as the
  // assistant answers and the open conversation is empty (an open one with anything in it is set aside).
  React.useEffect(() => {
    if (!handoff || review || !assistantUsable || !assistantAuthed) return;
    if (!chat.empty) { newChat(); return; }
    if (onHandoff) onHandoff(handoff);
    send(handoff.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a handoff is taken when the chat is ready for it
  }, [handoff, assistantUsable, assistantAuthed, chat.empty, !!review]);

  // A transcript under review offers nothing to act on.
  const reviewChat = { ...chat, usable: false, ask: () => {}, draft: () => {}, newChat: () => {}, open: () => {} };

  // What stands in the conversation's place: null while the conversation is shown, else
  // `{ view: "about" }` for what the person set about themselves,
  // `{ view: "memory", editing }` for what the assistant remembers — `editing` null for the list,
  // `{ memory }` for one open in the editor (a null memory is a new one), `{ key }` for the one a line in
  // the conversation names — `{ view: "knowledge", agent, know }` for the agent's knowledge, `agent` the one opened
  // from All agents (null for the site's own) and `know` the page that stands open (see AssistantKnowledge) —
  // `{ view: "skills" }` for what it knows how to do, or `{ view: "tools" }` for
  // what it can use, or `{ view: "hooks", page, … }` for the agent's hooks (see AssistantHooks), or `{ view: "notifications", settings }` for what it has told the person — `settings`
  // true for the switches in place of the list. Opening a
  // conversation, or turning to another assistant, leaves it.
  // Under it stands the page the site's frame opened, if any.
  const [opened, setPanel] = React.useState(null);
  const panel = opened || (page ? PAGES[page] : null);
  const atPageRoot = !!page && !!panel && panel.view === page && !panel.editing && !panel.settings;
  React.useLayoutEffect(() => { setPanel(null); }, [page]);
  const panelHostId = assistantHost ? assistantHost.id : null;
  React.useEffect(() => { setPanel(null); }, [activeId, panelHostId]);
  const panelClient = React.useMemo(
    () => (panelHostId && assistantAuthed && assistantUsable ? clientFor(panelHostId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clientFor is the surface's fixed capability; the host and whether it answers decide the client
    [panelHostId, assistantAuthed, assistantUsable]);
  // What the assistant has told the person is read from its own `/notifications` routes, through the
  // client's `request`. It is offered when the plugin answers `GET /notifications/kinds` with at least one
  // kind; a client without `request`, or a plugin without the routes, offers nothing. The inbox lives as
  // long as the host does so the unread count can mark the options button before the view is opened.
  const notificationsInbox = React.useMemo(() => {
    const client = panelClient;
    if (!client || typeof client.request !== "function") return null;
    return createNotificationInbox(createNotificationsClient({ request: (method, path, body) => client.request(method, path, body) }));
  }, [panelClient]);
  const inboxState = useWatchedInbox(notificationsInbox);
  const offersNotifications = !!notificationsInbox && inboxState.kinds.length > 0;
  const openNotifications = offersNotifications ? () => setPanel({ view: "notifications", settings: false }) : null;
  // The turn a card under an answer opened its conversation at, and the conversation that asked: the way back, and the ring round the
  // turn until the person scrolls. One opened from another keeps the one it was opened from, for the way back from that.
  const openPast = (turn) => {
    setPlace({ id: turn.conversationId, recordId: turn.recordId, at: turn.at, from: activeId, under: placeHere, seen: false });
    openConversationFromInbox(turn.conversationId);
  };
  const leavePast = () => {
    setPlace(placeHere.under);
    openConversationFromInbox(placeHere.from);
  };
  const openConversationFromInbox = (id) => {
    setPanel(null);
    if (!convos.some(c => c.id === id)) loadServerHistory();
    pickChat(id);
    if (page && onShowConversation) onShowConversation();
  };
  // A conversation the site asks to open, from an address a notification sent the person to.
  // A memory entry is opened once the assistant can be asked for it.
  const focusOnce = React.useRef(null);
  React.useEffect(() => {
    if (!focus || focusOnce.current === focus.nonce) return;
    if (focus.memoryKey) {
      if (!panelClient) return;
      focusOnce.current = focus.nonce;
      setPanel({ view: "memory", editing: { key: focus.memoryKey } });
      return;
    }
    focusOnce.current = focus.nonce;
    openConversationFromInbox(focus.conversationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a request is taken once, by its nonce
  }, [focus && focus.nonce, panelClient]);
  // An agent that says `memory: false` keeps no memory; one the assistant cannot answer for has it. Its Memory page is then the switch of
  // the search of past conversations alone, and an agent that searches none (`pastConversations: false`) has no page.
  const [memoryOff, setMemoryOff] = React.useState(false);
  const [pastOff, setPastOff] = React.useState(false);
  React.useEffect(() => {
    const client = assistantHost && assistantUsable && assistantAuthed ? clientFor(assistantHost.id) : null;
    const take = (a) => { setMemoryOff(!!a && a.memory === false); setPastOff(!!a && a.pastConversations === false); };
    if (!client || typeof client.agentInfo !== "function") { take(null); return undefined; }
    let live = true;
    client.agentInfo().then((a) => { if (live) take(a); }, () => { if (live) take(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only assistantHost.id is used (and in deps); the object is re-derived each render
  }, [assistantHost && assistantHost.id, assistantUsable, assistantAuthed]);
  const searchesPast = !pastOff && !!panelClient && typeof panelClient.pastConversations === "function";
  const openMemory = assistantAuthed && (!memoryOff || searchesPast) ? () => setPanel({ view: "memory", editing: null }) : null;
  // A line in the conversation opens the memory entry it names.
  const openMemoryKey = assistantAuthed ? (key) => setPanel({ view: "memory", editing: { key } }) : undefined;
  const editMemory = React.useCallback((editing) => setPanel({ view: "memory", editing }), []);
  // A site's own client offers skills and tools only when it has the call.
  const offers = (call) => !!panelHostId && assistantAuthed && typeof clientFor(panelHostId)[call] === "function";
  const openAbout = offers("profile") ? () => setPanel({ view: "about" }) : null;
  const openSkills = offers("skills") ? () => setPanel({ view: "skills" }) : null;
  const openTools = offers("tools") ? () => setPanel({ view: "tools" }) : null;
  const openPermissions = offers("permissions") ? () => setPanel({ view: "permissions" }) : null;
  const openContext = (panelClient && activeId && active && active.messages.length > 0 && typeof panelClient.context === "function")
    ? () => setPanel({ view: "context" }) : null;
  const openMonitors = offersMonitorList ? () => setPanel({ view: "monitors" }) : null;

  // The host's models are offered to whoever the assistant answers `GET /models` for: the people who run the host. A
  // refusal (403 for everyone else) or a client without the call offers nothing.
  const [offersModels, setOffersModels] = React.useState(false);
  React.useEffect(() => {
    if (!panelClient || typeof panelClient.models !== "function") { setOffersModels(false); return undefined; }
    let live = true;
    panelClient.models().then(() => { if (live) setOffersModels(true); }, () => { if (live) setOffersModels(false); });
    return () => { live = false; };
  }, [panelClient]);
  const openModels = offersModels ? () => setPanel({ view: "models" }) : null;

  // The agent's hooks are offered to whoever the assistant answers `GET /hooks` for: the people who run the host. A refusal
  // (403 for everyone else) or a client without the call offers nothing. Read again when one stops a turn, so the menu says so.
  const [hooksSeen, setHooksSeen] = React.useState(/** @type {import("./types.js").HookList | null} */ (null));
  const takeHooks = setHooksSeen;
  const brokenHooks = (hooksSeen ? hooksSeen.hooks : []).filter(h => h.on && h.broken).length;
  const hookDrafts = React.useRef({});
  const lastBroke = active && active.messages.length ? active.messages[active.messages.length - 1].brokenBy : undefined;
  React.useEffect(() => {
    if (!panelClient || typeof panelClient.hooks !== "function") { setHooksSeen(null); return undefined; }
    let live = true;
    panelClient.hooks().then((list) => { if (live) takeHooks(list); }, () => { if (live) setHooksSeen(null); });
    return () => { live = false; };
  }, [panelClient, lastBroke, takeHooks]);
  const openHooks = hooksSeen ? () => setPanel({ view: "hooks", page: "list" }) : null;
  // A hook opened from the answer it broke leads back to that conversation, saved or not; one opened from the list, to the list.
  const moveHooks = React.useCallback((view) => setPanel(prev => (prev && prev.fromAnswer && view.page === "list" ? null : { view: "hooks", ...view })), []);
  const brokenHere = hooksSeen ? {
    onOpen: (name) => {
      const hook = hooksSeen.hooks.find(h => h.name === name);
      setPanel(hook && hook.source === "operator" ? { view: "hooks", page: "editor", name, title: hook.title, point: hook.point, tool: hook.tool, fromAnswer: true } : { view: "hooks", page: "list" });
    },
  } : undefined;

  // The agent's knowledge is offered to whoever the assistant answers `GET /knowledge` for: the people who run the host.
  // A refusal (403 for everyone else) or a client without the call offers nothing.
  const [offersKnowledge, setOffersKnowledge] = React.useState(false);
  React.useEffect(() => {
    if (!panelClient || typeof panelClient.knowledge !== "function") { setOffersKnowledge(false); return undefined; }
    let live = true;
    panelClient.knowledge().then(() => { if (live) setOffersKnowledge(true); }, () => { if (live) setOffersKnowledge(false); });
    return () => { live = false; };
  }, [panelClient]);
  const openKnowledge = offersKnowledge ? () => setPanel({ view: "knowledge", agent: null, know: { page: "sources" } }) : null;
  const moveKnowledge = React.useCallback((view) => setPanel({ view: "knowledge", agent: view.agent, know: view.know }), []);

  // The person's memory as the chat itself uses it: Remember on a message, a picture or selected words, the drawer's
  // confirmation of it, and the questions a reading of what they shared asks.
  const openMemoryAt = React.useCallback((key) => setPanel({ view: "memory", editing: { key } }), []);
  const chatMemory = useChatMemory({
    client: panelClient, conversationId: activeId, messages: active ? active.messages : NO_MESSAGES, onOpen: openMemoryAt,
  });
  const { clearNotice: clearMemoryNotice, refresh: refreshMemory } = chatMemory;
  // The confirmation stands until the next message; a turn that ends may have changed the memory.
  const sentCount = active ? active.messages.filter((m) => m.role === "user").length : 0;
  React.useEffect(() => { clearMemoryNotice(); }, [sentCount, activeId, clearMemoryNotice]);
  React.useEffect(() => { if (!turnRunning) refreshMemory(); }, [turnRunning, refreshMemory]);
  // Leaving the Memory page reads the entries again: it may have changed them.
  const onMemoryPage = !!panel && panel.view === "memory";
  React.useEffect(() => { if (!onMemoryPage) refreshMemory(); }, [onMemoryPage, refreshMemory]);
  const dockMemory = chatMemory.asks.length > 0
    ? { asks: chatMemory.asks, onAnswer: chatMemory.answer, onOpen: openMemoryAt } : null;

  // The write-ups of the agent's knowledge waiting to be confirmed, for the drawer.
  const chatKnowledge = useChatKnowledge({ client: panelClient });
  const { refresh: refreshKnowledge } = chatKnowledge;
  React.useEffect(() => { if (!turnRunning) refreshKnowledge(); }, [turnRunning, refreshKnowledge]);
  const reviewWriteUp = React.useCallback((id) => setPanel({ view: "knowledge", agent: null, know: { page: "writeUp", id } }), []);
  // The drawer holds the write-ups that have a draft to confirm; one with every draft taken out waits on the Knowledge
  // page alone.
  const confirmable = React.useMemo(
    () => chatKnowledge.writeUps.filter((w) => keptDrafts(w).length > 0), [chatKnowledge.writeUps]);
  const dockKnowledge = chatKnowledge.manages && confirmable.length > 0
    ? { writeUps: confirmable, onReview: reviewWriteUp } : null;

  // A reminder the assistant sent of an entry kept from this conversation stands in it as an event line, when it was
  // sent, as the notifications record it.
  const reminderNotes = React.useMemo(() => {
    const items = (inboxState && inboxState.items) || [];
    const entries = new Map((chatMemory.list || []).map((m) => [m.key, m]));
    if (!activeId || entries.size === 0) return [];
    return items.flatMap((item) => {
      if (item.kind !== "reminder" || !item.url) return [];
      const key = new URL(item.url, "http://reminder.invalid").searchParams.get("memory");
      const entry = key ? entries.get(key) : null;
      const at = Date.parse(item.createdAt);
      if (!entry || entry.conversation !== activeId || !Number.isFinite(at)) return [];
      return [{
        key: "reminder:" + item.id, at, time: at, icon: "calendar-clock",
        text: "Reminder: " + String(entry.summary).replace(/\.$/, "") + " is tomorrow",
        action: { label: "Open", onClick: () => openMemoryAt(entry.key) },
      }];
    });
  }, [inboxState, chatMemory.list, activeId, openMemoryAt]);

  // The sub-agents of the open conversation, and what its cards and asks may do. On a sub-agent's own conversation the
  // handle also names the conversation that started it, and the header, the composer and the thread's last lines say so.
  const subsHere = (activeId && subagentsBy[activeId]) || [];
  const childOf = active && active.subagent ? active.subagent : null;
  // The conversation whose answer opened this one at a turn, while it is still there to go back to.
  const askedFrom = placeHere ? convos.find(c => c.id === placeHere.from) : undefined;
  const parentOfChild = childOf ? convos.find(c => c.id === childOf.parentId) : null;
  const parentTitle = childOf ? childOf.parentTitle || (parentOfChild ? conversationTitle(parentOfChild) : undefined) : undefined;
  const subClient = assistantHost && assistantUsable && assistantAuthed ? clientFor(assistantHost.id) : null;
  // The ask a sub-agent waits on is answered where any ask is, on the turn it waits in; the card then drops it without
  // waiting for the stream to say so.
  const replySubagentAsk = (msg, reply, message) => {
    const convId = activeId;
    return Promise.resolve(replyAsk(msg, reply, message)).then(() => {
      setSubagentsBy(prev => ({
        ...prev,
        [convId]: (prev[convId] || []).map(s => (s.ask && s.ask.requestId === msg.requestId ? { ...s, state: "working", ask: undefined } : s)),
      }));
    });
  };
  const subagentHandle = {
    current: (s) => (subagentsBy[s.parentId] || []).find(x => x.id === s.id) || s,
    waitsFor: (s) => reportWaitsFor(s, inboxes[s.parentId] || [], subagentsBy[s.parentId] || []),
    asking: subagentAsks(subsHere),
    parentTitle,
    onOpen: (s) => openConversationFromInbox(s.id),
    onStop: subClient && typeof subClient.stopTurn === "function" ? (s) => subClient.stopTurn(s.turnId) : undefined,
    onReply: subClient ? replySubagentAsk : undefined,
  };
  const notesWithSubagent = (childOf && parentTitle ? notesHere.concat(subagentNotes(childOf, parentTitle)) : notesHere)
    .concat(reminderNotes).sort((a, b) => a.at - b.at);

  // What a memory review of the conversation remembered may be forgotten from its lines, by the key each names, through
  // the memory route. Without the call, a transcript under review and an assistant that cannot be reached leave the
  // lines only read.
  const memoryReview = subClient && typeof subClient.deleteMemory === "function"
    ? { onForget: (line) => subClient.deleteMemory(line.key), onOpenMemories: openMemory || undefined } : undefined;
  // What waits on the person is told to the site's frame as it changes.
  const waits = convos.filter(c => c.id !== activeId || !conversationShown || !!panel).map(c => statusOf(c.id));
  const asksWaiting = waits.filter(s => s && (s.kind === "asks" || s.kind === "form")).length;
  const answersWaiting = waits.filter(s => s && s.kind === "new").length;
  const notificationsWaiting = offersNotifications ? inboxState.unread : 0;
  const onWaitingRef = React.useRef(onWaiting);
  onWaitingRef.current = onWaiting;
  React.useEffect(() => {
    if (onWaitingRef.current) onWaitingRef.current({ asks: asksWaiting, answers: answersWaiting, notifications: notificationsWaiting });
  }, [asksWaiting, answersWaiting, notificationsWaiting]);
  const panelTitle = !panel ? null
    : panel.view === "about" ? "About you"
    : panel.view === "skills" ? "Skills"
    : panel.view === "tools" ? "Tools"
    : panel.view === "context" ? "Context"
    : panel.view === "permissions" ? "Permissions"
    : panel.view === "monitors" ? "Monitors"
    : panel.view === "notifications" ? (panel.settings ? "Notification settings" : "Notifications")
    : panel.view === "models" ? "Models"
    : panel.view === "hooks" ? hooksHead(panel).title
    : panel.view === "knowledge" ? "Knowledge"
      : !panel.editing ? "Memory"
        : memoryTitle(panel.editing.memory || null);

  // The composer's switches, gathered into one menu where the composer is too narrow to label them.
  const [optsOpen, setOptsOpen] = React.useState(false);
  const optsRef = React.useRef(null);
  const ctxUsage = contextUsage(latestUsage(active && active.messages));
  const offersCompact = !!hostClient && typeof hostClient.compact === "function";
  const compactHere = (assistantUsable && offersCompact && active && active.messages.length > 0) ? compactActive : null;
  const optsCompact = useCompact(compactHere, () => setOptsOpen(false));
  // What each switch does in the state it stands at, said where it is pointed at.
  // An agent that names its settings names thinking among them: the mode stands on the composer, the others in this menu,
  // which shows one page at a time (a list's values, or the context's figures).
  const { settings: named, shell } = agentWork;
  const mode = named ? modeOf(named) : undefined;
  const others = named ? named.filter(s => s !== mode) : [];
  const thinks = named ? others.some(s => s.category === "thought_level" && s.value === true) : thinkOn;
  const settingChange = useSetting(agentWork.setSetting);
  const [optsPage, setOptsPage] = React.useState(/** @type {string | null} */ (null));
  const { clear: clearRefusal } = settingChange;
  React.useEffect(() => { if (!optsOpen) { setOptsPage(null); clearRefusal(); } }, [optsOpen, clearRefusal]);
  const pagedSetting = optsPage ? others.find(s => s.id === optsPage) : undefined;
  const [modeOpen, setModeOpen] = React.useState(false);
  const modeRef = React.useRef(null);
  React.useEffect(() => { if (!modeOpen) clearRefusal(); }, [modeOpen, clearRefusal]);
  // Who talks is no choice where the assistant said it neither hears nor speaks.
  const mayTalk = !hostSpeech || !!hostSpeech.hear || !!hostSpeech.speak;
  const cost = costWords(latestUsage(active && active.messages));
  const thinkTip = toggleCopy.thinking[thinkOn ? "on" : "off"];

  const [railOpen, setRailOpen] = React.useState(false);
  const railWrapRef = React.useRef(null);
  React.useEffect(() => {
    if (!railOpen) return;
    const h = (e) => { if (railWrapRef.current && !railWrapRef.current.contains(e.target)) setRailOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [railOpen]);
  React.useEffect(() => { setRailOpen(false); }, [activeId]);

  // A sent attachment read back for the bubble that shows it: the open conversation's through its own
  // assistant, a reviewed one's through the review route. A client without the call shows the name.
  const ownHostId = (active && active.hostId) || (assistantHost && assistantHost.id) || null;
  const loadOwnAttachment = React.useMemo(() => {
    const client = ownHostId && activeId ? clientFor(ownHostId) : null;
    if (!client || typeof client.attachment !== "function") return undefined;
    return (a) => client.attachment(activeId, a.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clientFor is the surface's fixed capability; the host and conversation decide the loader
  }, [ownHostId, activeId]);
  const reviewHostId = review && review.conversation ? review.hostId : null;
  const reviewConvId = review && review.conversation ? review.conversation.id : null;
  const reviewAttachmentLoader = React.useMemo(() => {
    if (!reviewHostId || !reviewConvId || !loadReviewAttachment) return undefined;
    return (a) => loadReviewAttachment(reviewHostId, reviewConvId, a);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadReviewAttachment is the surface's fixed capability; the host and conversation decide the loader
  }, [reviewHostId, reviewConvId]);

  const reviewPictureLoader = React.useMemo(() => {
    if (!reviewHostId || !reviewConvId || !loadReviewPicture) return undefined;
    return (image) => loadReviewPicture(reviewHostId, reviewConvId, image);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadReviewPicture is the surface's fixed capability; the host and conversation decide the loader
  }, [reviewHostId, reviewConvId]);
  // What the thread may do with the pictures in it: read them, say where each stands, open the form on
  // one's job, withdraw a job. A transcript under review offers none of the acts.
  const pictureApi = {
    load: loadPicture, listed: pics.listed,
    onAgain: drawsPictures ? openImageForm : undefined,
    onCancel: hostClient && typeof hostClient.cancelImage === "function" ? cancelPicture : undefined,
  };
  const reviewPictureApi = { load: reviewPictureLoader, listed: null };
  // The dock's pictures: those that wait on the person, and those already kept.
  const dockPictures = pics.listed ? {
    ...sortedPictures(pics.listed), load: loadPicture, onKeep: pics.keep, onDiscard: pics.discard,
    onAgain: drawsPictures ? openImageForm : undefined,
  } : undefined;
  const runningPictures = active
    ? picturesIn(active.messages).filter(r => r.status === "pending" || r.status === "queued" || r.status === "drawing").length : 0;

  // Review mode replaces the whole surface: no rail (there is no "your chats" here), no composer
  // (there is no review write, and a disabled input would still invite typing), and a banner that
  // cannot be scrolled away — a dock that is usually YOUR chat now holds someone else's, and that has
  // to be unmissable for as long as it is true.
  if (review && review.conversation) {
    const who = review.conversation.user
      ? (review.conversation.user.displayName || review.conversation.user.userId)
      : null;
    return (
      <ChatContext.Provider value={reviewChat}>
      <div className={"k-chat-page k-chat-page--review" + (docked ? " k-chat-page--docked" : "") + (framed ? " k-chat-page--framed" : "") + (pageClass ? " " + pageClass : "")}>
        <div className="k-chat-main">
          <div className="k-chat-main__head k-chat-head">
            <span className="k-chat-head__title" title={conversationTitle(review.conversation)}>
              {conversationTitle(review.conversation)}
            </span>
            <span className="k-chat-head__sub">
              {review.conversation.turnCount} turn{review.conversation.turnCount === 1 ? "" : "s"}
              {review.conversation.deleted ? " · deleted by its owner" : ""}
            </span>
            <div className="k-chat-head__actions">
              <IconButton icon="x" label="Close review" variant="ghost" size="sm" onClick={onExitReview} />
            </div>
          </div>

          <div className="k-chat-review__banner" role="status">
            <Icon name="lock" size={14} className="k-chat-review__lock" />
            <span className="k-chat-review__text">
              Reading{who ? <> <b>{who}</b>’s</> : " someone else’s"} conversation · read-only
            </span>
            <Button variant="outline" size="sm" onClick={onExitReview}>Back to your chat</Button>
          </div>

          <div className="k-chat-scroll">
            {reviewState === "loading" && (
              <div className="k-chat-start k-chat-start--note"><Spinner size={16} /><p>Loading the transcript</p></div>
            )}
            {reviewState === "error" && (
              <div className="k-chat-start k-chat-start--note">
                <h3 className="k-chat-start__greeting">Transcript unavailable</h3>
                <p className="k-chat-start__primer">This conversation could not be read.</p>
              </div>
            )}
            {reviewState === "ready" && reviewMessages && reviewMessages.length === 0 && (
              <div className="k-chat-start k-chat-start--note"><p className="k-chat-start__primer">No turns in this conversation</p></div>
            )}
            {reviewState === "ready" && reviewMessages && reviewMessages.length > 0 && (
              // Read-only: no onRun/onSaveBlueprint/onDraftEdit, so every actionable affordance a live
              // chat would offer is simply absent rather than present-and-inert.
              // readOnlyFeedback shows what the OWNER said about an answer without offering the reader
              // a way to say anything: a reviewer's opinion of someone else's conversation is a
              // different fact from that person's satisfaction, and this surface collects only the latter.
              <ChatThread messages={reviewMessages} user={user} assistantName={assistantName}
                renderEntry={renderEntry ? (m, i) => renderEntry(m, i, reviewApi) : undefined}
                renderCommand={renderReviewCommand} askView={profile.ask}
                renderCards={renderCards ? (m) => renderCards(m, reviewApi) : undefined}
                renderCallCard={callCard(reviewApi)}
                loadAttachment={reviewAttachmentLoader} pictures={reviewPictureApi}
                readOnlyFeedback />
            )}
          </div>
        </div>
      </div>
      </ChatContext.Provider>
    );
  }

  // The chat's own menu lists the pages the site's frame does not.
  const inMenu = (name, open) => (framePages.includes(name) ? null : open);
  const shown = (fn) => (...args) => { fn(...args); if (onShowConversation) onShowConversation(); };
  const empty = !active || active.messages.length === 0;
  // A page's way back is to its empty conversation, which is a new chat: one already waiting empty is
  // reopened rather than a second one started beside it.
  const backToStart = () => {
    const hostId = assistantHost && assistantHost.id;
    // An empty one waiting to be written in is reused; a conversation the assistant lists whose turns are
    // not read yet holds no messages here and is not empty.
    const unsent = (c) => c.messages.length === 0 && !(c.remote && c.turns !== 0);
    const waiting = convos.find(c => unsent(c) && (!hostId || !c.hostId || c.hostId === hostId));
    if (waiting) { setActiveId(waiting.id); setInput(""); }
    else newChat({ quiet: true });
  };
  return (
    <ChatContext.Provider value={chat}>
    <div className={"k-chat-page" + (docked ? " k-chat-page--docked" : "") + (railTarget ? " k-chat-page--railless" : "")
      + (asPage ? " k-chat-page--as-page" : "") + (framed ? " k-chat-page--framed" : "") + (pageClass ? " " + pageClass : "")}>
      {railTarget && createPortal(
        <div className="k-chat-convos">
          {convos.length > 0 && <div className="k-sidebar__group-label k-chat-convos__label">Recent</div>}
          <div className="k-chat-convos__list">
            {groupConversations(convos).map(({ convo: c, depth }) => {
              const lit = conversationShown && c.id === activeId;
              return (
                <div key={c.id}
                  className={"k-nav-item k-chat-convos__item" + (lit ? " k-nav-item--active" : "") + (depth ? " k-chat-convos__item--branch" : "")}
                  style={branchIndent(depth)}
                  role="link" tabIndex={0} aria-current={lit ? "page" : undefined}
                  onClick={shown(() => pickChat(c.id))}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); shown(() => pickChat(c.id))(); } }}>
                  {depth > 0 && <Icon name="corner-down-right" size={13} className="k-chat-convos__branch" />}
                  {renaming === c.id ? renameField(c) : <>
                  <span className="k-nav-item__label">{conversationTitle(c)}</span>
                  <ConversationStatus status={statusOf(c.id)} compact />
                  {offersRename && <RenameButton compact name={conversationTitle(c)} className="k-chat-convos__del" onRename={() => setRenaming(c.id)} />}
                  {offersDelete && <DeleteTwice compact name={conversationTitle(c)} className="k-chat-convos__del" onDelete={(e) => deleteChat(c.id, e)} />}
                  </>}
                </div>
              );
            })}
          </div>
        </div>,
        railTarget)}
      {listTarget && createPortal(
        <div className="k-chat-list">
          {convos.length === 0
            ? <EmptyState icon="messages-square" title="No conversations yet" />
            : (
              <div className="k-chat-list__rows">
                {groupConversations(convos).map(({ convo: c, depth }) => {
                  // The open one is marked on the page whatever is on screen: it is a list of conversations, and
                  // which one you are in is part of what it says.
                  const lit = c.id === activeId;
                  return (
                    <div key={c.id} className={"k-chat-list__item" + (lit ? " k-chat-list__item--active" : "") + (depth ? " k-chat-list__item--branch" : "")}
                      style={branchIndent(depth)}>
                      {renaming === c.id ? renameField(c) : <>
                      <button type="button" className="k-chat-list__open" aria-current={lit ? "page" : undefined}
                        onClick={shown(() => pickChat(c.id))}>
                        <Icon name={depth ? "corner-down-right" : "message-square"} size={16} />
                        <span className="k-chat-list__words">
                          <span className="k-chat-list__title">{conversationTitle(c)}</span>
                          <ConversationStatus status={statusOf(c.id)} />
                        </span>
                      </button>
                      {offersRename && <RenameButton name={conversationTitle(c)} onRename={() => setRenaming(c.id)} />}
                      {offersDelete && <DeleteTwice name={conversationTitle(c)} onDelete={(e) => deleteChat(c.id, e)} />}
                      </>}
                    </div>
                  );
                })}
              </div>
            )}
        </div>,
        listTarget)}
      {!railTarget && <aside className="k-chat-rail">
        <div className="k-chat-rail__list">
          {convos.length === 0 && <div className="k-chat-rail__empty">No conversations yet.</div>}
          {groupConversations(convos).map(({ convo: c, depth }) => (
            <div key={c.id}
              className={"k-chat-rail__item" + (c.id === activeId ? " k-chat-rail__item--active" : "") + (depth ? " k-chat-rail__item--branch" : "")}
              style={branchIndent(depth)}
              onClick={() => pickChat(c.id)}>
              <Icon name={depth ? "corner-down-right" : "message-square"} size={14} />
              {renaming === c.id ? renameField(c) : <>
              <span className="k-chat-rail__title">{conversationTitle(c)}</span>
              <ConversationStatus status={statusOf(c.id)} compact />
              {offersRename && <RenameButton compact name={conversationTitle(c)} className="k-chat-rail__del" onRename={() => setRenaming(c.id)} />}
              {offersDelete && <DeleteTwice compact name={conversationTitle(c)} className="k-chat-rail__del" onDelete={(e) => deleteChat(c.id, e)} />}
              </>}
            </div>
          ))}
        </div>
        {/* Foot of the rail, under the conversations — the settings page is about this surface
            rather than about any one chat, so it sits below the list rather than in it. At phone
            width the rail is display:none and the same route is the header's cog. */}
        {onOpenSettings && (
          <button type="button" className="k-chat-rail__settings" onClick={onOpenSettings}>
            <Icon name="settings" size={15} className="k-chat-rail__settings-icon" />
            <span>Settings</span>
          </button>
        )}
      </aside>}

      <div className="k-chat-main">
        {/* The header names the conversation being read; which assistant answers is the surface's
            to say. The connection shows here only when it is not fine \u2014 a healthy one is what the
            whole page already demonstrates. */}
        <div className={"k-chat-main__head k-chat-head" + (docked ? " k-chat-head--docked" : "") + (lifted ? " k-chat-head--lifted" : "")}>
          {/* Back leaves a conversation for the empty one, in every layout; in what stands in the
              conversation's place, it leaves a memory for the list and the list for the conversation. */}
          {panel ? !atPageRoot && (
            <IconButton icon="arrow-left" label="Back" variant="ghost" size="sm" className="k-chat-head__back"
              onClick={() => setPanel(panel.view === "knowledge" ? backFromKnowledge(panel)
                : panel.view === "hooks" ? (panel.fromAnswer || !hooksBack(panel) ? null : { view: "hooks", ...hooksBack(panel) })
                : panel.view === "memory" && panel.editing ? { view: "memory", editing: null }
                : panel.view === "notifications" && panel.settings ? { view: "notifications", settings: false } : null)} />
          ) : !empty && askedFrom ? (
            <IconButton icon="arrow-left" label={"Back to " + conversationTitle(askedFrom)} variant="ghost" size="sm"
              className="k-chat-head__back" onClick={leavePast} />
          ) : !empty && childOf ? (
            <IconButton icon="arrow-left" label={parentTitle ? "Back to " + parentTitle : "Back"} variant="ghost" size="sm"
              className="k-chat-head__back" onClick={() => openConversationFromInbox(childOf.parentId)} />
          ) : !empty && (
            <IconButton icon="arrow-left" label="Back" variant="ghost" size="sm"
              className="k-chat-head__back" onClick={backToStart} />
          )}
          {panel ? (
            <>
              <span className="k-chat-head__title">{panelTitle}</span>
              {panel.view === "hooks" && hooksHead(panel).sub && <span className="k-chat-head__sub">{hooksHead(panel).sub}</span>}
            </>
          ) : askedFrom ? (
            <>
              <span className="k-chat-head__title k-chat-head__title--child" title={conversationTitle(active)}>
                <span className="k-chat-head__parent">{conversationTitle(askedFrom) + " \u203a"}</span>
                <span className="k-chat-head__name">{conversationTitle(active)}</span>
              </span>
              <span className="k-chat-head__day">{pastDay(placeHere.at)}</span>
            </>
          ) : childOf ? (
            <span className="k-chat-head__title k-chat-head__title--child" title={conversationTitle(active)}>
              {parentTitle && <span className="k-chat-head__parent">{parentTitle + " \u203a"}</span>}
              <span className="k-chat-head__name">{conversationTitle(active)}</span>
            </span>
          ) : (
            <span className="k-chat-head__title" title={conversationTitle(active)}>{conversationTitle(active)}</span>
          )}
          {!panel && !askedFrom && childOf && <Pill size="sm" className="k-chat-head__tag">Sub-agent</Pill>}
          {conn.tone !== "online" && (
            <span className={"k-chat-head__conn k-chat-head__conn--" + conn.tone} role="status">
              <span className="k-chat-head__dot" aria-hidden="true"></span>
              {conn.label}
            </span>
          )}
          {HostPicker && !panel && (
            <span className="k-chat-head__host">
              <HostPicker hosts={assistantHosts} current={assistantHost} onSelect={pickAssistantHost} />
            </span>
          )}
          <div className="k-chat-head__actions">
            {panel && panel.view === "hooks" && panel.page === "list" && hooksSeen && hooksSeen.scripts && (
              <Button variant="outline" size="sm" icon="plus" onClick={() => moveHooks({ page: "when" })}>Add</Button>
            )}
            {!panel && renderSlot(slots.headerActions, chat)}
            {/* The phone-width and dock replacement for the rail (CSS decides, at the breakpoint
                that hides it), so the rail's foot travels here with it. */}
            {!panel && <div className="k-chat-head__nav">
              {!railTarget && !listTarget && (
                <ChatHistory convos={convos} activeId={activeId} onPick={pickChat} onDelete={offersDelete ? deleteChat : undefined} onRename={offersRename ? renameChat : undefined} onOpen={loadServerHistory} loading={histLoading}
                  statusOf={statusOf}
                  sheet={asPage} head={renderSlot(slots.history, chat)} />
              )}
              {onOpenSettings && (
                <IconButton icon="settings" label="Settings" variant="ghost" size="sm" onClick={onOpenSettings} />
              )}
            </div>}
            {!panel && (
              <ChatOptions onMemory={inMenu("memory", openMemory)} onAbout={inMenu("about", openAbout)} onSkills={inMenu("skills", openSkills)}
                onTools={inMenu("tools", openTools)} onPermissions={inMenu("permissions", openPermissions)}
                onMonitors={inMenu("monitors", openMonitors)}
                onNotifications={inMenu("notifications", openNotifications)} unread={framePages.includes("notifications") ? 0 : notificationsWaiting} onModels={openModels} onKnowledge={openKnowledge} onHooks={openHooks} brokenHooks={brokenHooks}
                onDelete={active && offersDelete ? () => deleteChat(active.id) : null} />
            )}
            {docked && !asPage && showPin && (
              <IconButton icon={pinned ? "pin" : "pin-off"} label={pinned ? "Unpin" : "Pin"} variant="ghost" size="sm"
                pressed={!!pinned} disabled={pinDisabled} onClick={onTogglePin}
                title={pinDisabled ? "Not enough room to pin" : pinned ? "Unpin \u00b7 float over the page" : "Pin \u00b7 push the page aside"} />
            )}
            {/* A docked chat collapses into the side it stands on, as the sidebar collapses into its own;
                a chat that is the page has nothing to collapse into. */}
            {docked && onClose && (
              <IconButton icon="panel-right-close" label="Hide assistant" title="Hide" variant="ghost" size="sm" onClick={onClose} />
            )}
          </div>
        </div>

        {/* What the assistant remembers, knows how to do or can use stands in the conversation's place.
            The thread and the composer stay mounted under it, so going back finds the conversation as
            it was left: its scroll, the draft in the composer. */}
        {panel && (
          <div className="k-chat-scroll k-chat-panel">
            {panel.view === "about" ? (
              <AssistantProfile client={panelClient}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so what you set about yourself can’t be read until it’s back.</Notice>} />
            ) : panel.view === "skills" ? (
              <AssistantSkills client={panelClient}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so what it can do can’t be read until it’s back.</Notice>} />
            ) : panel.view === "tools" ? (
              <AssistantTools client={panelClient}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so what it can use can’t be read until it’s back.</Notice>} />
            ) : panel.view === "context" ? (
              <ChatContextView client={panelClient} conversationId={activeId} signal={contextSignal(active && active.messages, turnRunning)}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so the context can’t be read until it’s back.</Notice>} />
            ) : panel.view === "permissions" ? (
              <AssistantPermissions client={panelClient} here={rulesHere}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so what it may do can’t be read until it’s back.</Notice>} />
            ) : panel.view === "monitors" ? (
              <AssistantMonitors client={panelClient} version={monitorsSeen} onStop={stopMonitor}
                titleOf={(id) => { const c = convos.find(x => x.id === id); return c ? conversationTitle(c) : ""; }}
                onOpenConversation={openConversationFromInbox}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so your monitors can’t be read until it’s back.</Notice>} />
            ) : panel.view === "models" ? (
              <AssistantModels client={panelClient}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so its models can’t be read until it’s back.</Notice>} />
            ) : panel.view === "hooks" ? (
              <AssistantHooks client={panelClient} view={panel} onView={moveHooks} drafts={hookDrafts} onList={takeHooks}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so its hooks can’t be read until it’s back.</Notice>} />
            ) : panel.view === "knowledge" ? (
              <AssistantKnowledge client={panelClient} view={{ agent: panel.agent, know: panel.know }} onView={moveKnowledge}
                onChanged={refreshKnowledge} BodyEditor={MemoryBodyEditor}
                titleOf={(id) => { const c = convos.find(x => x.id === id); return c ? conversationTitle(c) : ""; }}
                onOpenConversation={openConversationFromInbox}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so its knowledge can’t be read until it’s back.</Notice>} />
            ) : panel.view === "notifications" ? (
              <AssistantInbox inbox={notificationsInbox} settings={!!panel.settings}
                onSettings={() => setPanel({ view: "notifications", settings: true })}
                onOpenConversation={openConversationFromInbox}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so what it has told you can’t be read until it’s back.</Notice>} />
            ) : (
              <AssistantMemory
                client={panelClient}
                unavailable={<Notice tone="warn">The assistant can’t be reached, so what it remembers can’t be read until it’s back.</Notice>}
                editing={panel.editing}
                onEdit={editMemory}
                BodyEditor={MemoryBodyEditor}
                keepsMemory={!memoryOff} searchesPast={searchesPast}
                onOpenProfile={openAbout || undefined}
                onOpenConversation={openConversationFromInbox}
                titleOf={(id) => { const c = convos.find(x => x.id === id); return c ? conversationTitle(c) : ""; }} />
            )}
          </div>
        )}
        {/* The assistant's voice shows at the header's lower edge, over the thread, which stays where it is. */}
        <ChatPresence active={presenceActive} level={presenceLevel} drawnBack={personTalking} muted={sessionSpeaks && muted} />
        <div className="k-chat-scroll" ref={scrollRef} onScroll={onThreadScroll} hidden={!!panel}>
          {signInAsk ? (
            <ChatSignIn ask={signInAsk} onStart={signIn.start} onCancel={signIn.cancel} />
          ) : empty ? (
            <div className="k-chat-start">
              {slots.start != null ? renderSlot(slots.start, chat) : <DefaultStart />}
            </div>
          ) : (
            <ChatThread messages={active.messages} user={user} assistantName={assistantName}
              renderEntry={renderOwnEntry} renderCommand={renderCommand} renderCards={renderOwnCards} renderCallCard={renderOwnCallCard}
              onRate={rateTurn} onUseCommand={offerCommand} onAnswer={answerQuestions} onReply={replyAsk} askView={profile.ask}
              loadAttachment={loadOwnAttachment} pictures={pictureApi} onOpenMemory={openMemoryKey}
              monitors={monitorHandle} notes={notesWithSubagent} shell={shell}
              onAnswerForm={offersForms ? answerForm : undefined} formAsked={formAsked}
              subagents={subagentHandle} review={memoryReview}
              rows={rowsShown}
              onFork={canFork ? fork : undefined} onEdit={canRewind ? startEdit : undefined} onRetry={canRewind ? retry : undefined}
              onReadAloud={canReadAloud ? readAnswerAloud : undefined}
              readingIndex={readAloud.reading} readFailedIndex={readAloud.failed}
              editingIndex={editingIndex >= 0 ? editingIndex : null}
              onOpenConversation={openConversationFromInbox} onOpenChange={openChangesAt}
              onOpenPast={openPast} place={turnHere} placeRef={placeRef}
              onContinue={continueTurn} onResume={resumeTurn} onCarryOn={() => send("Continue")} hooks={brokenHere} onSignIn={onSignIn}
              waiting={inboxHere} onSendNow={heldInbox.onSendNow} onWait={heldInbox.onWait} onCancelInput={heldInbox.onCancel}
              unattended={runUnattended} remember={childOf ? undefined : chatMemory.remember} rules={rulesHere} />
          )}
        </div>

        <div className="k-chat-composer" hidden={!!panel || !!signInAsk}>
          {!assistantUsable && (
            <div className="k-chat-composer__downhint" role="status">
              <Icon name="triangle-alert" size={14} />
              <span>
                {assistantHost
                  ? awayNotice
                  : assistantHosts.length
                    ? "Pick which assistant to talk to"
                    : "No assistant is answering right now"}
              </span>
            </div>
          )}
          {slots.aboveComposer != null ? renderSlot(slots.aboveComposer, chat) : <DefaultAboveComposer chat={chat} />}
          {/* The drawer is the one thing over the composer, joined to the box's top edge: the conversation's held messages,
              the todo list, and the changes and pictures that wait on the person. */}
          {(active || dockMemory || dockKnowledge || chatMemory.notice) && (
            <ChatChangesDock changes={active ? active.messages.filter(isChange).map(changeView) : []}
              onKeep={keepChange} onUndo={undoChange} open={changesOpen} onOpenChange={onDockOpenChange} at={changesAt}
              pictures={dockPictures} todos={todoList} held={heldInbox} rules={dockRules}
              notice={chatMemory.notice} memory={dockMemory} knowledge={dockKnowledge}
              watching={monitorsHere ? { monitors: monitorsHere, onStop: stopMonitor } : null}
              running={{ commands: agentWork.background, shell, subagents: subsHere.filter(subagentRuns), handle: subagentHandle }} forms={dockForms} />
          )}
          {editing && (
            <div className="k-chat-composer__edit" role="status">
              <span className="k-chat-composer__edit-text">Editing a message · what follows it is rewound when you send</span>
              <IconButton icon="x" label="Stop editing" variant="ghost" size="xs" onClick={() => stopEditing()} />
            </div>
          )}
          {voiceSession.mine && !typingIn ? (
            <div className="k-chat-composer__box k-chat-composer__box--voice">
              <ChatVoiceBar state={voiceState} heard={heardNow} level={micLevel} muted={muted}
                onMute={toggleMute} onType={() => setTypingIn(true)} onEnd={voiceSession.close} />
            </div>
          ) : (
            <div className={"k-chat-composer__box" + (dragging ? " k-chat-composer__box--drop" : "")} ref={composerRef}
              onPaste={onComposerPaste}
              onDragOver={onComposerDragOver} onDragLeave={() => setDragging(false)} onDrop={onComposerDrop}>
              <ComposerAttachments items={attached} onRemove={removeAttached} />
              {attachTooLong && <p className="k-chat-composer__attach-note" role="alert">{attachTooLong}</p>}
              {/* Name the assistant only where there is a choice of them. HostPicker is the
                  surface saying it addresses several, so there this reads "Message hotrod's
                  assistant" and stays useful; a surface with one assistant has nothing to
                  disambiguate and would just be restating its own name back at itself. The command
                  surface is advertised only when this assistant offers one. */}
              <MarkdownTextarea
                ref={taRef}
                rows={1}
                value={input}
                placeholder={childOf ? "Message this sub-agent"
                  : commandCatalog.length > 0
                    ? ["Message the assistant \u00b7 / for commands", "Message the assistant"]
                    : "Message the assistant"}
                ghost={hintFor(input, commandCatalog)}
                onChange={onInputChange}
                onKeyDown={onKeyDown} />
              <ChatCommandMenu
                items={commandMenu.items}
                active={commandMenu.active}
                anchorRef={composerRef}
                onPick={applyCompletion} />
              {/* The conversation's switches and its context stand behind one button, at every width. */}
              <div className="k-chat-composer__bar">
                {/* Two pickers, because one cannot offer both: Chrome on Android shows a picture picker
                    as the camera and the photos, and only the File System Access picker as the phone's
                    file browser (pickFiles). The file picker takes anything, and the assistant refuses
                    on the chip what it cannot read. */}
                {(attachLimits || offersPictures) && (
                  <>
                    <IconButton ref={attachRef} icon="plus" variant="ghost" size="sm" className="k-chat-composer__attach"
                      label={plusLabel}
                      title={plusLabel}
                      aria-haspopup="menu"
                      aria-expanded={attachOpen}
                      onClick={() => { setAttachOpen(o => !o); refreshImagePresets(); }} />
                    {attachLimits && (
                      <input ref={fileInputRef} type="file" multiple hidden
                        onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
                    )}
                  </>
                )}
                {assistantHost && (
                  <div className="k-chat-composer__opts">
                    <IconButton ref={optsRef} icon="sliders-horizontal" variant="ghost" size="sm"
                      label={"Chat options" + ([thinks && "Thinking on", mayTalk && who !== "both-type" && WHO_TALKS.find(w => w.value === who).label]
                        .filter(Boolean).map((s, i) => (i ? ", " : ": ") + s).join(""))}
                      title="Chat options"
                      aria-haspopup="dialog" aria-expanded={optsOpen} onClick={() => setOptsOpen(o => !o)} />
                    <span className="k-chat-composer__dots" aria-hidden="true">
                      {thinks && <i className="k-chat-composer__dot" />}
                      {mayTalk && who !== "both-type" && <i className="k-chat-composer__dot" />}
                    </span>
                  </div>
                )}
                {/* The conversation's own rules stand in the drawer; this opens it at them. */}
                {dockRules && (
                  <IconButton icon="shield-question" label="Rules here" title="Rules here" variant="ghost" size="sm"
                    aria-haspopup="dialog" aria-expanded={changesOpen && rulesAsked} onClick={openRules} />
                )}
                {mode && <SettingButton ref={modeRef} setting={mode} open={modeOpen} onClick={() => setModeOpen(o => !o)} />}
                <span className="k-chat-composer__bar-spacer"></span>
                {voiceSession.mine && <Pill size="sm" tone="accent" dot="live" className="k-chat-composer__handsfree">Hands-free</Pill>}
                {voiceSession.mine && (
                  <IconButton icon="audio-lines" label="Voice bar" title="Voice bar" variant="ghost" size="sm" onClick={() => setTypingIn(false)} />
                )}
                {turnRunning && <IconButton icon="square" label="Stop the answer" variant="outline" size="sm" onClick={stop} />}
                {!input.trim() && attached.length === 0
                  ? (personTalks(who) && !voiceSession.mine && voiceSession.offered && assistantUsable
                    ? <Button variant="primary" size="sm" icon="audio-lines" onClick={talkNow}>Talk</Button>
                    : null)
                  : <Button variant="primary" size="sm" icon="arrow-up" onClick={() => send()}
                      disabled={!canSend || !assistantUsable}
                      aria-label="Send" title={assistantUsable ? "Send" : "Assistant unavailable"} />}
              </div>
            </div>
          )}
          {empty && assistantHost && <p className="k-chat-composer__note">{privacyNotice}</p>}
          {childOf && parentTitle && <p className="k-chat-composer__note">{parentTitle + " hears what you said in its next report"}</p>}
          {rewindAsk && (() => {
            const convo = convos.find(c => c.id === rewindAsk.convId);
            const at = convo ? userAt(convo.messages, rewindAsk.ordinal) : -1;
            const holds = at >= 0 ? holdsFor(convo, at) : [];
            return (
              <ConfirmDialog title={rewindAsk.retry ? "Retry this answer?" : "Rewind and send?"}
                confirm={rewindAsk.retry ? "Retry" : "Rewind and send"} busyLabel="Sending"
                onConfirm={() => confirmRewind(rewindAsk)} onClose={() => setRewindAsk(null)}>
                <p>Everything after this message leaves the conversation.</p>
                {(holds.length > 0 || turnRunning) && (
                  <>
                    {holds.length > 0 && <p>These happened after it and still hold; the assistant is told about them.</p>}
                    <ul className="k-chat-holds">
                      {holds.map((h) => (
                        <li key={h.kind + ":" + (h.msg ? h.msg.cmdId : h.item.id)} className="k-chat-holds__item">
                          <span className="k-chat-holds__title">{holdTitle(h)}</span>
                          <span className="k-chat-holds__outcome">{h.outcome}</span>
                        </li>
                      ))}
                      {turnRunning && (
                        <li className="k-chat-holds__item">
                          <span className="k-chat-holds__title">The answer being written</span>
                          <span className="k-chat-holds__outcome">stops first</span>
                        </li>
                      )}
                    </ul>
                  </>
                )}
              </ConfirmDialog>
            );
          })()}
          <ChatMenu open={attachOpen} setOpen={setAttachOpen} anchorRef={attachRef} label="Attach"
            align={asPage ? undefined : "start"} className="k-chat-menu--attach">
            {attachLimits && (
              <Button variant="ghost" size="sm" wide icon="paperclip" role="menuitem" className="k-chat-menu__item"
                onClick={() => { setAttachOpen(false); pickFiles(); }}>
                Attach file
              </Button>
            )}
            {offersPictures && (
              <Button variant="ghost" size="sm" wide icon="image-plus" role="menuitem" className="k-chat-menu__item"
                disabled={!drawsPictures} onClick={() => { setAttachOpen(false); openImageForm(); }}>
                Generate image
              </Button>
            )}
            {/* A drawing that cannot run says so where it is used, in plain words; whoever runs the host is one press
                from the Models page that says why. */}
            {offersPictures && !drawsPictures && (
              <div className="k-chat-menu__why">
                <span>Drawing isn’t available here right now</span>
                {openModels && (
                  <Button variant="link" size="xs" onClick={() => { setAttachOpen(false); openModels(); }}>Models</Button>
                )}
              </div>
            )}
          </ChatMenu>
          <ChatImageForm open={imageForm.open} onClose={closeImageForm} anchorRef={composerRef} presets={imagePresets}
            initial={imageForm.job} prompt={imageForm.prompt} nonce={imageForm.nonce} running={runningPictures}
            onSubmit={submitImage} />
          {mode && (
            <ChatMenu open={modeOpen} setOpen={setModeOpen} anchorRef={modeRef} label={mode.name} align={asPage ? undefined : "start"} className="k-chat-menu--values">
              <SettingChoices setting={mode} change={settingChange} onDone={() => setModeOpen(false)} />
              <SettingFailed why={settingChange.failed} />
            </ChatMenu>
          )}
          <ChatMenu open={optsOpen} setOpen={setOptsOpen} anchorRef={optsRef} role="dialog" label="Chat options" align={asPage ? undefined : "start"}
            className="k-chat-menu--options">
            {pagedSetting ? (
              <>
                <MenuBack title={pagedSetting.name} onBack={() => { clearRefusal(); setOptsPage(null); }} />
                <SettingChoices setting={pagedSetting} change={settingChange} onDone={() => setOptsPage(null)} />
              </>
            ) : optsPage === CONTEXT_PAGE ? (
              <>
                <MenuBack title="Context" onBack={() => setOptsPage(null)} />
                <ContextFigures usage={ctxUsage} cost={cost} />
              </>
            ) : <>
            {others.map((s) => <SettingRow key={s.id} setting={s} change={settingChange} onOpen={() => { clearRefusal(); setOptsPage(s.id); }} />)}
            {!named && <div className="k-chat-menu__row" title={thinkTip}>
              <Icon name="lightbulb" size={14} className="k-chat-menu__icon" />
              <span className="k-chat-menu__label">Thinking</span>
              <Toggle on={thinkOn} label="Thinking" onChange={toggleThinking} />
            </div>}
            {mayTalk && <div className="k-chat-menu__head" id="k-chat-who-talks">Who talks</div>}
            {mayTalk && <div className="k-chat-menu__choice">
              <RadioGroup orientation="vertical" size="sm" label="Who talks" value={who} onChange={chooseWho}
                options={WHO_TALKS.map((w) => ({
                  value: w.value, label: w.label,
                  disabled: (personTalks(w.value) && !voiceSession.offered) || (assistantTalks(w.value) && !canReadAloud),
                  title: speakBlocked && assistantTalks(w.value) ? "This browser will not play audio on this page." : undefined,
                }))} />
            </div>}
            {/* Compacting is offered here, beside how full the conversation is, whenever there is a
                conversation to compact; a reply that reported no usage leaves the measure out. */}
            {(ctxUsage || compactHere || cost) && (
              <>
                {(!named || others.length > 0 || mayTalk) && <div className="k-chat-menu__sep" role="separator" />}
                <div className={"k-chat-menu__row" + (ctxUsage && ctxUsage.warn ? " k-chat-menu__row--ctxwarn" : "")}>
                  {(() => {
                    const mark = ctxUsage
                      ? <ContextRing pct={ctxUsage.pct} />
                      : <Icon name="rotate-ccw" size={14} className="k-chat-menu__icon" />;
                    const words = ctxUsage ? `Context ${ctxUsage.pct}% used` : "Context";
                    // An assistant that lists what fills the window has a page for it; the figures of any other open here.
                    const open = openContext || (typeof hostClient?.context !== "function" && (ctxUsage || cost) ? () => setOptsPage(CONTEXT_PAGE) : null);
                    return open
                      ? (
                        <button type="button" className="k-chat-menu__open" onClick={() => { if (openContext) setOptsOpen(false); open(); }}>
                          {mark}
                          <span className="k-chat-menu__label">{words}</span>
                          <Icon name="chevron-right" size={14} className="k-chat-menu__icon" />
                        </button>
                      )
                      : <>{mark}<span className="k-chat-menu__label">{words}</span></>;
                  })()}
                  {offersCompact && <Button variant="outline" size="xs" busy={optsCompact.compacting} disabled={!compactHere}
                    onClick={optsCompact.run}>
                    Compact
                  </Button>}
                </div>
                {optsCompact.note && <div className="k-chat-menu__note">{optsCompact.note}</div>}
              </>
            )}
            </>}
            <SettingFailed why={settingChange.failed} />
          </ChatMenu>
        </div>
      </div>
    </div>
    </ChatContext.Provider>
  );
}

export { Chat, CHAT_PRIVACY_NOTICE, DEFAULT_PROFILE, DEFAULT_TOGGLE_COPY };
