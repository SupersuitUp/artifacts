export { parseArtifactSource, ARTIFACT_KINDS, PAGE_HISTORY, type ArtifactMeta, type ArtifactKind, type PageHistory } from './front-matter.js'
export { ArtifactMarkdown, artifactUrlTransform, type EmbedCtx } from './render.js'
export { narrationText, narrationTextFromMarkdown, normalizeWord } from './narration.js'
export { readerMarkdown } from './hidden-comments.js'
export { placesOf, deckProblems, headingName, COVER, PLACE, PLACE_NAME, RESERVED_NAMES, outlineOf, type Place, type Claim, type DeckOutline } from './deck.js'
export { readOfDeck, readOfEveryone, deckNumbersOf, deckVersions, type DeckPlaceRow, type DeckRead, type DeckReads, type DeckNumbers, type DeckVersions, type NotRead } from './deck-summary.js'
export { createArtifactStore, newArtifactId, cleanNote, kindOf, listOfKind, MAX_CHANGE_NOTE_CHARS, type ArtifactListItem, type ArtifactStore, type ArtifactRecord, type SaveResult, type SaveInput, type VersionEntry, type VersionRecord } from './store.js'
export { isPublishAuthed, isPublisherAuthed, type PublishAuth } from './auth.js'
export { mintPublisherPass, verifyPublisherPass, PUBLISHER_PASS_TTL_SECONDS, type Publisher } from './publisher.js'
export { createArtifactAssets, contentTypeFor, FILE_TYPES, fileTypeFor, INLINE_TYPES, showsInline, contentDisposition, storedName, hashedName, ASSET_NAME, ASSET_DIGEST, PRIVATE_READ_TTL_MS, type ArtifactAssets, type ArtifactAssetsOptions } from './assets.js'
export { isUnlocked, keyHash, unlockCookieName, unlockedUrl } from './unlock.js'
export { verifyPass, mintPass, verifyGrant, mintGrant, decide, firstName, signInUrl, safeReturnPath, GRANT_COOKIE, ACCESS_LEVELS, type Access, type Reader, type AllowEntry, type Decision } from './reader.js'
export { createReadersStore, summarize, FLAG_KINDS, type ReadersStore, type FlagKind, type SessionDoc, type FlagDoc, type ReaderSummary } from './readers-store.js'
export { readAlertsDue, readSecondsFor, wordCount, localDay, READ_ALERT_KINDS, WORDS_PER_MINUTE, FINISHED_SCROLL, FINISHED_SHARE, QUIET_AFTER_DAYS, QUIET_WINDOW_DAYS, FRESH_HOURS, type ReadAlert, type ReadAlertKind, type ReadAlertInput, type ReaderEvent } from './read-alerts.js'
export { parseStateConfig, effectiveWriters, slotVisibility, checkValue, shapeChanges, SLOT_NAME, MAX_VALUE_BYTES, MAX_MANY_PER_READER, ANON_WRITES_PER_MINUTE, MAX_ENTRIES_PER_SLOT, SHARED_LIMIT, type StateConfig, type SlotDef, type Shape, type Visibility, type Writers } from './state.js'
export { createStateStore, createMemoryStateStore, readerKeyFor, type StateStore, type StateEntry, type Writer } from './state-store.js'
export { firestoreIndexesFor, missingIndexOf, COMMENTS_FEED_INDEX, type FirestoreIndex, type FirestoreIndexesFile } from './firestore-indexes.js'
export { stateView, responsesOf, responsesCsv, type SlotView, type Tally, type SharedEntry, type Response as StateResponse } from './state-view.js'
export { slugify, headingsOf, blocksOf, scanWidgets, mergeWidgetState, mergeChecklistState, checklistsOf, checklistSendIds, checklistAnswerIds, checklistSyncs, hasNotesWidget, checkNoteValue, placeNotes, NOTES_SLOT, MAX_NOTE_CHARS, type Heading, type NotesWidget, type NoteValue, type PlacedNote } from './widgets.js'
export { parsePageFence, FRAME_RULES, PAGE_LANG, type PageBlock } from './page-block.js'
export { parseSimulatorFence, simulatorSrc, parseEmbedFence, embedSrc, fitFrom, FIT_MESSAGE, EMBED_KINDS, type SimulatorBlock, type EmbedBlock, type EmbedKind } from './simulator.js'
export { CHECKLIST_SLOT, checklistStorageKey, checkChecklistValue, parseChecklistFence, type ChecklistBlock, type ChecklistItem, type ChecklistValue } from './checklist.js'
export { textAnchorFrom, findText, blockId, parseAnchor, CONTEXT_CHARS, MAX_QUOTE_CHARS, BLOCK_ID, type Anchor, type TextAnchor, type RegionAnchor, type TimeAnchor, MAX_TIME_S, momentLabel } from './anchor.js'
export { createResolveDigests, noticesFor, composeDigest, resolverName, itemsOf, emailKey, burstKey, stopToken, verifyStopToken, maskEmail, RESOLVE_DIGEST_QUIET_MS, RESOLVE_DIGEST_MAX_WAIT_MS, RESOLVE_DIGEST_LEASE_MS, RESOLVE_DIGEST_MAX_ATTEMPTS, RESOLVE_DIGEST_STOP_PATH, DIGEST_BODY_CHARS, DIGEST_QUOTE_CHARS, type ResolveEvent, type DigestItem, type Burst, type Digest, type DigestStatus, type ResolveDigestStore, type DigestMessage, type DigestSender, type ResolveDigestOptions, type ComposeOptions, type FlushReport } from './resolve-digest.js'
export { createResolveDigestStore, createMemoryResolveDigestStore } from './resolve-digest-store.js'
export { COMMENTS_SLOT, COMMENTS_MODES, COMMENT_TRANSCRIPTS, MAX_COMMENT_CHARS, mergeCommentsState, validateComment, type CommentsMode, type CommentsVisible, type CommentValue } from './comments.js'
export { REACTION_EMOJIS, isSingleEmoji, setEmojiReaction, applyReaction, marksOf, reactionCounts, withoutReactions, checkReaction, EMOJI_MAX_LENGTH, MAX_REACTIONS_PER_COMMENT, MAX_REACTIONS_PER_READER, REACTION_NOT_EMOJI, REACTION_NO_COMMENT, REACTION_FULL, type ReactionMark, type ReactionCount } from './reactions.js'
export { createPersonalStore, createMemoryPersonalStore, validatePersonal, personalAudioDir, MAX_PERSONAL_PER_READER, type PersonalStore, type PersonalNote, type PersonalNoteValue } from './personal-store.js'
export { deepgramTranscriber, openaiTranscriber, type Transcriber } from './transcribe.js'
export { AUDIO_TYPES, audioExtFor, audioTypeFor, baseMime, MAX_AUDIO_BYTES, MAX_MEMO_MS, MEMO_NAME, commentAudioPath, isCommentAudioPath, personalAudioPath, isPersonalAudioPath } from './audio.js'
export { settleOnPublish, applySettingsPatch, withComments, declaredOf, passwordDigest, newPageKey, type DeclaredSettings, type LiveSettings, type SettingsPatch } from './settings.js'
export type { PageSettings, SettingsFact, AccessLevel } from '../reader/settings-sheet.js'
// Per-reader links: the host-facing surface only. The signing and token primitives stay internal.
export { ridLink, parseRidParam, verifyRid, isUnfurlAgent, usableSecret, RECIPIENT_SECRET_MIN, ridOfReaderKey } from './recipients.js'
export { createRecipientsStore, memoryRecipientsStore, summarizeViews, readerViews, type RecipientsStore, type Recipient, type RecipientsRecord, type ViewDoc, type RecipientSummary, type SummarizeOptions, type Provenance, type MintRefusal, LEGACY_KEY } from './recipients-store.js'
export { parseGoal, goalCta, ctasIn, outcomeThresholds, GOAL_KINDS, DEFAULT_GOAL, CTA_ID, ACK_CTA, MAX_CLICKS_PER_SESSION, OUTCOMES, OUTCOME_READ_SECONDS, OUTCOME_RETURN_GAP_MS, OUTCOME_THRESHOLDS, type ArtifactGoal, type Outcome, type OutcomeThresholds } from './goal.js'
export { migrateMemosToPrivate, MEMO_KEY, type MemoMigration } from './migrate-memos.js'
export { ensurePrivateBucketCors, isPermissionDenied, probePrivateBucketCors, type PrivateCorsProbe, privateBucketCorsRule, mergePrivateCors, ruleCovers, hubOriginsOf, PRIVATE_CORS_METHODS, PRIVATE_CORS_HEADERS, type CorsRule, type PrivateCorsResult } from './bucket-cors.js'
export { parseTranscriptFence, scanVoiceNotes, transcriptFenceFromWords, wordsFromWhisperJson, isAudioSrc, isVideoSrc, TRANSCRIPT_LANG, MAX_TRANSCRIPT_WORDS, type TranscriptParagraphs, type TimedWord, type VoiceNoteBlock, type NoteKind } from './voice-note.js'
export { fileLinks, fileNoun, sizeWords, parseFileBody, type FileBody, type PrivateUrl } from './file-page.js'
export { SIGN_IN_PROVIDERS, SIGN_IN_WORDS, providersFor, signInOutcome, providerOf, shouldLink, shouldSendVerification, isFreshSignIn, FRESH_SIGN_IN_SECONDS, isPopupProvider, shouldTryMicrosoftTrust, emailLinkContinueUrl, looksLikeEmail, EMAIL_LINK_STORAGE_KEY, type SignInProviderId, type SignInProvider, type SignInShow } from './sign-in.js'
export {
  parseVoiceEcard, parseVoiceEcardTimings, timingsFromJson, readerGreeting, GREETING_NAME, letterParagraphs, letterMismatch, readAlong, wordState, reachedLastWord,
  spreadGeom, viewportSize, cardBox, closeSpot, CLOSE_SIZE, CLOSE_BAND, tiltHint, wrapFrontCrop, nextPhase, WRAP_FRONT,
  parseVoiceEcardGift, GIFT_LINES, verseBreaks, withVerse, pocketSpot, giftFaceBox, GIFT_RESERVE, TILT_RESERVE, nextGiftPhase, REF_POCKET, GIFT_ASPECT, GIFT_LIFT_MS, GIFT_TURN_MS, GIFT_RETURN_MS, GIFT_SINK_MS, GIFT_GLINT_AFTER_MS, type VoiceEcardGift, type GiftPhase, GIFT_LINK_STYLES, type GiftLinkStyle,
  VOICE_ECARD_OCCASIONS, VOICE_ECARD_FONTS, VOICE_ECARD_KEYS, ENVELOPE_COLORS, DEFAULT_ENVELOPE, LINER_FOR, LINER_FOR_ENVELOPE, WAX_SEALED, MATTE, linerFor, RISE_MS, OPEN_MS, ZOOM_MS, CLOSE_MS, OPENING_MS,
  type VoiceEcardSpec, type VoiceEcardTiming, type VoiceEcardOccasion, type VoiceEcardFont, type VoiceEcardPhase, type EnvelopeChoice, type EnvelopeColor, type SpreadGeometry,
} from './voice-ecard.js'
export {
  createRecordStore, memoryRecordStore, parseBatchInput, firstWaiting, entriesOf, RECORD_BATCH_ID, RECORD_SLUG, MAX_BATCH_PEOPLE,
  type RecordStore, type RecordBatch, type RecordEntry, type RecordPerson, type RecordBatchInput, type RecordTake, type RecordStatus,
} from './record-store.js'
export { MIX, VOICE_RMS, mixLength, bedLevel, bedCurve, blockLevels, duckGains, voiceGain, limit as limitPeaks, encodeWav } from './mix.js'
