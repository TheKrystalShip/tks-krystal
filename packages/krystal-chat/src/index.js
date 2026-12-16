// @thekrystalship/krystal-chat — the assistant chat, the assistant's settings pages and the client of
// the assistant wire contract. It builds on @thekrystalship/krystal, which a site installs beside it.
// The styles are separate: import "@thekrystalship/krystal-chat/styles.css" once, or the individual
// sheets under "@thekrystalship/krystal-chat/styles/" to place them in a cascade of your own.

export { AssistantChatsPage, AssistantPage } from "./assistant/AssistantPages.jsx";
export { AssistantPermissions } from "./assistant/AssistantPermissions.jsx";
export { AssistantProfile } from "./assistant/AssistantProfile.jsx";
export { AssistantEvents } from "./assistant/AssistantEvents.jsx";
export { AssistantSchedules } from "./assistant/AssistantSchedules.jsx";
export { AssistantMonitors } from "./assistant/AssistantMonitors.jsx";
export { Chat, CHAT_PRIVACY_NOTICE, DEFAULT_PROFILE as CHAT_DEFAULT_PROFILE, DEFAULT_TOGGLE_COPY as CHAT_TOGGLE_COPY } from "./chat/Chat.jsx";
export { ChatEvidence } from "./chat/ChatFrame.jsx";
export { ChatActivity } from "./chat/ChatActivity.jsx";
export {
  ChatBlock, ChatGreeting, ChatSuggestionChips, useChat,
} from "./chat/slots.jsx";
export {
  ChatCommand, ChatDaySeparator, ChatEvent, ChatEventRow, ChatFileChange, ChatVerify,
} from "./chat/ChatMessageParts.jsx";
export { ChatAsk } from "./chat/ChatAsk.jsx";
export { ChatChange, ChatChangeDiff, ChatChangesDock } from "./chat/ChatChanges.jsx";
export { ChatPictureCard, ChatPictureTile, PictureThumb } from "./chat/ChatPictures.jsx";
export { ChatImageForm } from "./chat/ChatImageForm.jsx";
export { ChatScheduleCard, ChatScheduleNote, ChatSchedulesButton, ChatWakeSource } from "./chat/ChatSchedules.jsx";
export { ChatEventSubscriptionCard, ChatEventsButton, ChatSilentNote } from "./chat/ChatEventSubscriptions.jsx";
export { ChatMonitorCard } from "./chat/ChatMonitors.jsx";
export { ChatSubagentAsk, ChatSubagentCard, ChatSubagentSource } from "./chat/ChatSubagents.jsx";
export {
  SUBAGENT_TOOL, isSubagent, subagentState, subagentStatus, subagentNotes, sourceText,
} from "./chat/subagents.js";
export { ChatReview } from "./chat/ChatReview.jsx";
export { memorySourceWords, reviewWords } from "./chat/memories.js";
export { EVENT_SUBSCRIBE, EVENT_LIST, EVENT_REMOVE, EVENT_TOOLS, isEventSubscription, eventStanding, eventLine, eventLastRunWords } from "./chat/events.js";
export {
  SCHEDULE_CREATE, SCHEDULE_LIST, SCHEDULE_REMOVE, SCHEDULE_TOOLS, isSchedule, scheduleStanding, schedulePaused, scheduleLine, scheduleNotes,
} from "./chat/schedules.js";
export {
  MONITOR, isMonitor, monitorStanding, monitorLine, monitorEnd, monitorProgress, monitorNotes,
} from "./chat/monitors.js";
export { useConversationPictures, sortedPictures } from "./chat/usePictures.js";
export {
  GENERATE_IMAGE, IMAGE_FRAMES, jobOfArguments, pictureState, pictureShape, isFormJob, jobBody,
} from "./chat/pictures.js";
export { isChange, changeStanding, changeWords, numberedDiff, editTotals, holdsAfter } from "./chat/changes.js";
export { ChatCard, ChatCardRow, ChatCardRows, ConfidenceBadge } from "./chat/ChatCard.jsx";
export { ChatBranchMarker } from "./chat/ChatBranch.jsx";
export { ChatHistory, ConversationStatus } from "./chat/ChatHistory.jsx";
export { ChatMessage } from "./chat/ChatMessage.jsx";
export { ChatThread } from "./chat/ChatThread.jsx";
export { ChatMessageAttachments, ComposerAttachments, ChatLightbox } from "./chat/ChatAttachments.jsx";
export { prepareAttachment, acceptFor, textOverLimit, sizeLabel } from "./chat/attachments.js";
export { MarkdownTextarea } from "./chat/MarkdownTextarea.jsx";
export { renderMarkdown } from "./chat/markdown.jsx";
export { VoiceComposerBar, VoiceNoteBubble, useVoiceRecorder } from "./chat/VoiceNote.jsx";
export { AssistantPageSlot, AssistantSurface, useAssistantSurface } from "./assistant/AssistantSurface.jsx";
export { HANDOFF_MS, askAssistant, openConversation } from "./assistant/assistantAsk.js";
export { createAssistantClient } from "./lib/assistantClient.js";
export { HEALTH_INTERVAL_MS, assistantHealthOf, useAssistantStanding } from "./lib/assistantHealth.js";
export { LIMITS as HANDS_FREE_LIMITS, SESSION_LIMITS as VOICE_SESSION_LIMITS, createTriggerListener, createUtteranceListener, matchTrigger, micMeter, openMicrophone, parseTriggers, recoverRequest, triggerInScan, useHandsFree } from "./lib/handsFree.js";
export { armAudio, createSpokenReply } from "./chat/spokenReply.js";
export { chatAudio } from "./chat/chatAudio.js";
export { TALK_OVER_DEFAULT, TALK_OVER_MODES, TALK_OVER_RESTORE_MS, createTalkOver, useTalkOver, useTalkOverMode } from "./chat/talkOver.js";
export { ChatPresence } from "./chat/ChatPresence.jsx";
export { useConversationStream } from "./chat/useConversationStream.js";
export { SEGMENT_LIMITS, createSegmentListener } from "./lib/segmentListener.js";
export { loadVoiceActivity, voiceActivitySupported } from "./lib/voiceActivity.js";
export { KEEP_ALIVE_MS, useVoiceSession } from "./chat/useVoiceSession.js";
export {
  NEW_CHAT_TITLE, conversationTitle, uid as chatUid, toolLabel, promotePendingCards, reduceTurnFrame,
  proposalMessage, waitingProposal, settleProposal, questionMessage, answersText,
  scaffoldHistory, scaffoldConversation, latestUsage,
  adoptServerConversation, mergeServerConversations, groupConversations, branchCut, rewindCut, askedBy,
  forgetConversations,
} from "./chat/conversation.js";
