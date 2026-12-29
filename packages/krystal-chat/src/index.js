// @thekrystalship/krystal-chat — the assistant chat, the assistant's settings pages and the client of
// an assistant. It builds on @thekrystalship/krystal, which a site installs beside it.
// The styles are separate: import "@thekrystalship/krystal-chat/styles.css" once, or the individual
// sheets under "@thekrystalship/krystal-chat/styles/" to place them in a cascade of your own.

export { AssistantChatsPage, AssistantPage } from "./assistant/AssistantPages.jsx";
export { AssistantPermissions } from "./assistant/AssistantPermissions.jsx";
export { AssistantProfile } from "./assistant/AssistantProfile.jsx";
export { AssistantMemory } from "./assistant/AssistantMemory.jsx";
export { AssistantMonitors } from "./assistant/AssistantMonitors.jsx";
export { AssistantPast } from "./assistant/AssistantPast.jsx";
export { Chat, CHAT_PRIVACY_NOTICE, DEFAULT_PROFILE as CHAT_DEFAULT_PROFILE } from "./chat/Chat.jsx";
export { ChatEvidence } from "./chat/ChatFrame.jsx";
export { ChatActivity } from "./chat/ChatActivity.jsx";
export {
  ChatBlock, ChatGreeting, ChatSuggestionChips, useChat,
} from "./chat/slots.jsx";
export {
  ChatDaySeparator, ChatEvent, ChatEventRow,
} from "./chat/ChatMessageParts.jsx";
export { ChatAsk } from "./chat/ChatAsk.jsx";
export { ChatForm } from "./chat/ChatForm.jsx";
export { ChatPlan } from "./chat/ChatPlan.jsx";
export { ChatSignIn } from "./chat/ChatSignIn.jsx";
export { ChatWord } from "./chat/ChatWord.jsx";
export { ChatCommandCard } from "./chat/ChatShell.jsx";
export { ChatChange, ChatChangeDiff, ChatChangesDock } from "./chat/ChatChanges.jsx";
export { ChatPictureCard, ChatPictureTile, PictureThumb } from "./chat/ChatPictures.jsx";
export { ChatImageForm } from "./chat/ChatImageForm.jsx";
export { ChatWakeSource } from "./chat/ChatWakeSource.jsx";
export { ChatQuietNote, ChatSilentNote } from "./chat/ChatQuietNotes.jsx";
export { ChatMonitorCard } from "./chat/ChatMonitors.jsx";
export { ChatPastCards } from "./chat/ChatPast.jsx";
export { ChatSubagentAsk, ChatSubagentCard, ChatSubagentSource } from "./chat/ChatSubagents.jsx";
export {
  SUBAGENT_TOOL, isSubagent, subagentState, subagentStatus, subagentNotes, sourceText,
} from "./chat/subagents.js";
export { ChatReview } from "./chat/ChatReview.jsx";
export { memorySourceWords, reviewWords } from "./chat/memories.js";
export {
  MONITOR, isMonitor, monitorStanding, monitorLine, monitorEnd, monitorProgress, monitorNotes, inWords,
} from "./chat/monitors.js";
export { useConversationPictures, sortedPictures } from "./chat/usePictures.js";
export {
  GENERATE_IMAGE, isPictureEvent, jobOfArguments, pictureState, pictureShape, isFormJob, jobBody,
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
export { ChatMicLevel, ChatVoiceBar } from "./chat/ChatVoiceBar.jsx";
export { WHO_TALKS, WHO_TALKS_DEFAULT, assistantTalks, personTalks, useWhoTalks } from "./chat/whoTalks.js";
export { AssistantPageSlot, AssistantSurface, useAssistantSurface } from "./assistant/AssistantSurface.jsx";
export { HANDOFF_MS, askAssistant, openConversation } from "./assistant/assistantAsk.js";
export { createAssistantClient } from "./lib/assistantClient.js";
export { HEALTH_INTERVAL_MS, assistantHealthOf, useAssistantStanding } from "./lib/assistantHealth.js";
export { SESSION_LIMITS as VOICE_SESSION_LIMITS, createUtteranceListener, micMeter, openMicrophone, useHandsFree } from "./lib/handsFree.js";
export { armAudio, createSpokenReply } from "./chat/spokenReply.js";
export { chatAudio } from "./chat/chatAudio.js";
export { TALK_OVER_RESTORE_MS, createTalkOver, useTalkOver } from "./chat/talkOver.js";
export { ChatPresence } from "./chat/ChatPresence.jsx";
export { usePersonEvents } from "./chat/usePersonEvents.js";
export { SEGMENT_LIMITS, createSegmentListener } from "./lib/segmentListener.js";
export { loadVoiceActivity, voiceActivitySupported } from "./lib/voiceActivity.js";
export { useVoiceSession } from "./chat/useVoiceSession.js";
export {
  NEW_CHAT_TITLE, conversationTitle, scaffoldHistory, scaffoldConversation, latestUsage,
  adoptServerConversation, mergeServerConversations, groupConversations, branchCut, rewindCut, askedBy,
  forgetConversations,
} from "./chat/conversation.js";
export {
  uid as chatUid, toolLabel, promotePendingCards, changeMessage, settleChange, questionMessage, answersText,
} from "./chat/entries.js";
export { applyMessage } from "./chat/turn.js";
export { soundOf } from "./lib/acpRead.js";
