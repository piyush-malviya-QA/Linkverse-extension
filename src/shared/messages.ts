import type { AnalysisResult } from '../background/analyze'
import type { Link, Collection } from '../types/interfaces'

// ── Popup → SW ───────────────────────────────────────────────────────────────

export interface AnalyzeTabMessage {
  type: 'ANALYZE_TAB'
  tabId: number
  tabUrl: string
  tabTitle: string
}

export interface SaveLinkMessage {
  type: 'SAVE_LINK'
  result: AnalysisResult
  tags: string[]
  collectionId: string | null
}

export interface ListCollectionsMessage {
  type: 'LIST_COLLECTIONS'
}

export interface ListLinksMessage {
  type: 'LIST_LINKS'
}

export interface DeleteLinkMessage {
  type: 'DELETE_LINK'
  id: string
}

export interface UpdateLinkMessage {
  type: 'UPDATE_LINK'
  id: string
  tags: string[]
  collectionId: string | null
}

export interface CreateCollectionMessage {
  type: 'CREATE_COLLECTION'
  name: string
}

export interface FetchImageMessage {
  type: 'FETCH_IMAGE'
  url: string
}

export interface RenameCollectionMessage {
  type: 'RENAME_COLLECTION'
  id: string
  name: string
}

export interface DeleteCollectionMessage {
  type: 'DELETE_COLLECTION'
  id: string
}

export interface RenameTagMessage {
  type: 'RENAME_TAG'
  oldName: string
  newName: string
}

export interface DeleteTagMessage {
  type: 'DELETE_TAG'
  name: string
}

export interface SetActiveUserMessage {
  type: 'SET_ACTIVE_USER'
  userId: string
}

export interface SyncNowMessage {
  type: 'SYNC_NOW'
}

export type SWMessage =
  | AnalyzeTabMessage
  | SaveLinkMessage
  | ListCollectionsMessage
  | ListLinksMessage
  | DeleteLinkMessage
  | UpdateLinkMessage
  | CreateCollectionMessage
  | FetchImageMessage
  | RenameCollectionMessage
  | DeleteCollectionMessage
  | RenameTagMessage
  | DeleteTagMessage
  | SetActiveUserMessage
  | SyncNowMessage

// ── SW → Popup ───────────────────────────────────────────────────────────────

export interface AnalysisResponse {
  type: 'ANALYSIS_RESULT'
  result: AnalysisResult
}

export interface SaveResponse {
  type: 'SAVE_RESULT'
  saved: boolean
  duplicate: boolean
  link: Link | null
}

export interface CollectionsResponse {
  type: 'COLLECTIONS_RESULT'
  collections: Collection[]
}

export interface LinksResponse {
  type: 'LINKS_RESULT'
  links: Link[]
}

export interface DeleteResponse {
  type: 'DELETE_RESULT'
  success: boolean
}

export interface UpdateResponse {
  type: 'UPDATE_RESULT'
  link: Link
}

export interface CollectionCreatedResponse {
  type: 'COLLECTION_CREATED'
  collection: Collection
}

export interface CollectionUpdatedResponse {
  type: 'COLLECTION_UPDATED'
  collection: Collection
}

export interface CollectionDeletedResponse {
  type: 'COLLECTION_DELETED'
  success: boolean
}

export interface TagUpdatedResponse {
  type: 'TAG_UPDATED'
  affected: number
}

export interface ActiveUserSetResponse {
  type: 'ACTIVE_USER_SET'
}

export interface SyncDoneResponse {
  type: 'SYNC_DONE'
  ok: boolean
  reason?: string
}

export interface ImageDataResponse {
  type: 'IMAGE_DATA'
  dataUrl: string | null
}

export interface ErrorResponse {
  type: 'ERROR'
  message: string
}

export type SWResponse =
  | AnalysisResponse
  | SaveResponse
  | CollectionsResponse
  | LinksResponse
  | DeleteResponse
  | UpdateResponse
  | CollectionCreatedResponse
  | CollectionUpdatedResponse
  | CollectionDeletedResponse
  | TagUpdatedResponse
  | ActiveUserSetResponse
  | SyncDoneResponse
  | ImageDataResponse
  | ErrorResponse
