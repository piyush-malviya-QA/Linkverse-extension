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

export interface GetSyncStatusMessage {
  type: 'GET_SYNC_STATUS'
}

export interface PairDeviceMessage {
  type: 'PAIR_DEVICE'
  secret: string
  wsUrl: string
}

export interface UnpairDeviceMessage {
  type: 'UNPAIR_DEVICE'
}

export interface GetPairingInfoMessage {
  type: 'GET_PAIRING_INFO'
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
  | GetSyncStatusMessage
  | PairDeviceMessage
  | UnpairDeviceMessage
  | GetPairingInfoMessage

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

export interface ImageDataResponse {
  type: 'IMAGE_DATA'
  dataUrl: string | null
}

export interface ErrorResponse {
  type: 'ERROR'
  message: string
}

export interface SyncStatusResponse {
  type: 'SYNC_STATUS'
  status: 'disconnected' | 'connecting' | 'syncing' | 'synced' | 'not_configured'
  lastSyncAt: number | null
  paired: boolean
}

export interface PairResponse {
  type: 'PAIR_RESULT'
  success: boolean
  error?: string
}

export interface PairingInfoResponse {
  type: 'PAIRING_INFO'
  qrPayload: string  // JSON {docId, secret, wsUrl} — render as QR, mobile scans it
  created: boolean   // true if a fresh secret was just minted
}

export type SWResponse =
  | AnalysisResponse
  | SaveResponse
  | CollectionsResponse
  | LinksResponse
  | DeleteResponse
  | UpdateResponse
  | CollectionCreatedResponse
  | ImageDataResponse
  | ErrorResponse
  | SyncStatusResponse
  | PairResponse
  | PairingInfoResponse
