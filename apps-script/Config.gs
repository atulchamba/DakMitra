/**
 * DakMitra — Central Configuration & Declarative Google Sheets Schema
 * Clean-room architecture for multi-office district nodal correspondence
 * (Samagra Shiksha Chamba / DIET Saru + 15 Block BPO & BEEO pilot offices).
 *
 * All secrets (GEMINI_API_KEY, DATABASE_ID, ROOT_FOLDER_ID, etc.) live in
 * Apps Script Project Properties — never in this file or GitHub.
 */

const APP_CONFIG = {
  NAME: 'DakMitra',
  DISTRICT: 'Chamba',
  STATE: 'Himachal Pradesh',
  TIME_ZONE: 'Asia/Kolkata',
  DEFAULT_LOCALE: 'en-IN',
  MAX_UPLOAD_BYTES: 10 * 1024 * 1024, // 10 MB per scan/attachment
  ALLOWED_MIMES: [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv',
    'application/rtf',
    'text/rtf',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.oasis.opendocument.presentation',
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/zip',
    'application/x-zip-compressed',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav'
  ],
  ALLOWED_EXTENSIONS: [
    'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
    'txt', 'csv', 'rtf', 'odt', 'ods', 'odp',
    'jpg', 'jpeg', 'png', 'gif', 'webp',
    'zip', 'mp3', 'wav'
  ],
  AUTH: {
    TOKENINFO_URL: 'https://oauth2.googleapis.com/tokeninfo',
    ISSUERS: ['https://accounts.google.com', 'accounts.google.com']
  },
  SESSION: {
    TTL_SECONDS: 21600,        // 6 hours sliding on REAL user actions only (not changeStamp polls)
    MAX_AGE_MS: 14 * 3600000,  // 14 hours hard absolute cap
    CACHE_PREFIX: 'PS_SESS_'
  },
  CACHE: {
    PUBLIC_KEY: 'PS_PUBLIC_FEED_V1',
    PUBLIC_TTL_SEC: 900,       // 15 minutes (warmed every 5 min atomically)
    CHUNK_CHARS: 25000,        // Safe for 3-byte Devanagari UTF-8 under 100 KB CacheService limit
    MAX_CHUNKS: 40,
    CHANGE_STAMP_KEY: 'PS_CHANGE_STAMP',
    CHANGE_STAMP_TTL_SEC: 21600
  },
  WARMUP: {
    HANDLER: 'warmPublicCache',
    INTERVAL_MINUTES: 5
  },
  GEMINI: {
    DEFAULT_MODEL: 'gemini-3.8-flash',
    FALLBACK_MODELS: ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    ENDPOINT_BASE: 'https://generativelanguage.googleapis.com/v1beta/models/',
    MODELS_LIST_URL: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
    DISCOVERED_CACHE_KEY: 'DM_GEMINI_MODEL_V1'
  }
};

/**
 * Enumerations shared across API validation and Sheet seeding.
 */
const ENUMS = {
  OFFICE_TYPES: ['District', 'DIET', 'BPO', 'BEEO', 'Cluster', 'School'],
  ROLES: ['Clerk', 'Coordinator', 'Assistant', 'Officer', 'Admin', 'Uploader', 'Publisher', 'Administrator'],
  APP_ROLES: ['Uploader', 'Publisher', 'Administrator'],
  GROUPS: ['Staff', 'DEOs', 'BPOs', 'BEEOs', 'GSSS', 'GHS', 'GMS', 'GPS'],
  MANUAL_FORMATS: [
    'Letter',
    'Office Memorandum',
    'Office Order',
    'D.O. Letter',
    'U.O. Note',
    'Endorsement'
  ],
  PRIORITIES: ['Most Immediate', 'Immediate', 'Urgent', 'Time-bound', 'Ordinary'],
  PRIORITY_DAYS: {
    'Most Immediate': 0,
    'Immediate': 0,
    'Time-bound': 1,
    'Urgent': 1,
    'Ordinary': 3
  },
  INWARD_MODES: ['Email', 'Post', 'By hand', 'WhatsApp/Digital', 'Fax', 'Other'],
  DISPATCH_MODES: ['Portal + Email', 'Email', 'By hand', 'Post', 'Registered post', 'Speed post'],
  RECIPIENT_STATUSES: ['Sent', 'Received', 'Replied', 'Accepted', 'Returned'],
  VERBAL_STATUSES: ['Open', 'Done', 'Converted'],
  DRAFT_STATUSES: ['Draft', 'Pending Approval', 'Approved', 'Dispatched'],
  VISIBILITY: ['Internal', 'Public', 'Private'],
  PUB_STATES: ['Draft', 'Published'],
  ACTION_PRIORITY_DAYS: {
    'Most Immediate': 0,
    'Immediate': 1,
    'Urgent': 2,
    'Time-bound': 0,
    'Ordinary': 5
  },
  LETTER_STATES: ['Assigned', 'Not my subject', 'Action taken', 'Returned', 'Closed'],
  RECEIPT_PROBLEMS: ['Not my subject', 'Enclosure missing', 'Not signed', 'Not legible'],
  ATR_LETTER_KINDS: [
    'Reply to the sender',
    'Letter to block / school officials',
    'Request for information / data',
    'Letter to an office',
    'Other'
  ],
  ISSUE_MODES: ['Email', 'By hand', 'Post', 'Registered post', 'Speed post', 'Fax'],
  FIXED_SENDERS: {
    diet: {
      id: 'diet',
      label: 'Principal, DIET Chamba',
      prefix: 'EDN-CHM-DIET-',
      color: '#7A1C1C',
      accent: '#C98A2B',
      title: 'District Institute of Education and Training (DIET)',
      subtitle: 'Chamba at Saru, District Chamba, Himachal Pradesh',
      signatureLines: [
        'Principal',
        'District Institute of Education and Training,',
        'Chamba at Saru, District Chamba,',
        'Himachal Pradesh.'
      ]
    },
    dpo: {
      id: 'dpo',
      label: 'District Project Officer (Samagra Shiksha)',
      prefix: 'EDN-CHM-SS-',
      color: '#0B3D91',
      accent: '#E39A1B',
      title: 'Office of the District Project Officer (Samagra Shiksha)',
      subtitle: 'DIET Chamba at Saru, District Chamba, Himachal Pradesh',
      signatureLines: [
        'District Project Officer (SS)-cum-',
        'Deputy Director of School Education (Quality),',
        'DIET Chamba at Saru, District Chamba,',
        'Himachal Pradesh.'
      ]
    }
  }
};

/**
 * Normalized Google Sheets schema (one master spreadsheet, 13 tabs).
 * Text columns explicitly formatted as '@' so phone numbers, UDISE codes,
 * diary/dispatch numbers, and leading zeros are never corrupted by Sheets.
 */
const SCHEMA = {
  Offices: {
    name: 'Offices',
    textCols: ['OfficeId', 'ParentOfficeId', 'Code', 'BlockName', 'Phone'],
    headers: [
      'OfficeId', 'OfficeName', 'ShortName', 'OfficeType', 'BlockName',
      'ParentOfficeId', 'Code', 'PrimaryColor', 'AccentColor',
      'LetterheadTitle', 'LetterheadSubtitle', 'Address', 'Phone',
      'Email', 'LogoUrl', 'DriveFolderId', 'Active', 'UpdatedAt', 'LetterheadUrl'
    ]
  },
  People: {
    name: 'People',
    textCols: ['PersonId', 'Phone'],
    headers: [
      'PersonId', 'FullName', 'Email', 'Phone', 'Designation',
      'Active', 'CreatedAt', 'UpdatedAt'
    ]
  },
  Memberships: {
    name: 'Memberships',
    textCols: ['MembershipId', 'PersonId', 'OfficeId'],
    headers: [
      'MembershipId', 'PersonId', 'Email', 'OfficeId', 'Role',
      'TitleAtOffice', 'IsPrimary', 'CanApproveDraft', 'Active', 'AddedAt'
    ]
  },
  Interventions: {
    name: 'Interventions',
    textCols: ['InterventionId', 'OfficeId', 'Code', 'DriveFolderId'],
    headers: [
      'InterventionId', 'OfficeId', 'Code', 'Name', 'CoordinatorEmail',
      'CoordinatorName', 'AssistantEmail', 'AssistantName',
      'DriveFolderId', 'Description', 'Active', 'UpdatedAt'
    ]
  },
  InwardRegister: {
    name: 'InwardRegister',
    textCols: ['EntryId', 'OfficeId', 'Year', 'DiaryNo', 'LetterNo', 'DriveFileId', 'InterventionId'],
    headers: [
      'EntryId', 'OfficeId', 'Year', 'DiaryNo', 'ReceivedDate', 'Mode',
      'SenderName', 'SenderOffice', 'LetterNo', 'LetterDate', 'Subject',
      'InterventionId', 'Priority', 'DueDate', 'AssignedToEmail',
      'Status', 'Visibility', 'DriveFileId', 'FileName', 'FileUrl',
      'ExtractedText', 'OcrSource', 'OcrReviewedBy', 'OcrReviewedAt',
      'Remarks', 'CreatedBy', 'CreatedAt', 'UpdatedAt'
    ]
  },
  OutwardRegister: {
    name: 'OutwardRegister',
    textCols: ['DispatchId', 'OfficeId', 'Year', 'DispatchNo', 'RefNo', 'LinkedInwardId', 'DraftId', 'InterventionId', 'DriveFileId'],
    headers: [
      'DispatchId', 'OfficeId', 'Year', 'DispatchNo', 'DispatchDate',
      'Format', 'RefNo', 'Subject', 'InterventionId', 'LinkedInwardId',
      'DraftId', 'Priority', 'ReplyDueDate', 'Mode', 'Visibility',
      'Summary', 'BodyText', 'ExtractedText', 'ApprovedBy', 'ApprovedAt',
      'DriveFileId', 'PdfUrl', 'CreatedBy', 'CreatedAt', 'UpdatedAt'
    ]
  },
  DispatchRecipients: {
    name: 'DispatchRecipients',
    textCols: ['RowId', 'DispatchId', 'RecipientOfficeId', 'ReplyFileId'],
    headers: [
      'RowId', 'DispatchId', 'SenderOfficeId', 'RecipientOfficeId',
      'RecipientName', 'IsCopyTo', 'Status', 'ReceivedAt', 'RepliedAt',
      'ReplyNote', 'ReplyFileId', 'ReplyFileUrl', 'DecisionBy',
      'DecisionAt', 'DecisionNote', 'UpdatedAt'
    ]
  },
  VerbalDirections: {
    name: 'VerbalDirections',
    textCols: ['DirectionId', 'OfficeId', 'InterventionId', 'ConvertedRefId'],
    headers: [
      'DirectionId', 'OfficeId', 'WhoName', 'WhoEmail', 'What',
      'DueDate', 'Priority', 'InterventionId', 'Status',
      'ConvertedType', 'ConvertedRefId', 'CompletionNote',
      'CreatedBy', 'CreatedAt', 'UpdatedAt'
    ]
  },
  Drafts: {
    name: 'Drafts',
    textCols: ['DraftId', 'OfficeId', 'InterventionId', 'LinkedInwardId', 'ApprovedPdfFileId'],
    headers: [
      'DraftId', 'OfficeId', 'Format', 'InterventionId', 'LinkedInwardId',
      'Subject', 'AddresseeText', 'CopyToText', 'RefContext', 'KeyPoints',
      'BodyText', 'SignatoryName', 'SignatoryDesignation', 'Status',
      'AiModel', 'ApprovedBy', 'ApprovedAt', 'ApprovedPdfFileId',
      'ApprovedPdfUrl', 'CreatedBy', 'CreatedAt', 'UpdatedAt'
    ]
  },
  Categories: {
    name: 'Categories',
    textCols: ['CategoryId'],
    headers: ['CategoryId', 'Name', 'SortOrder', 'Active']
  },
  Bookmarks: {
    name: 'Bookmarks',
    textCols: ['BookmarkId', 'PersonId', 'TargetId'],
    headers: ['BookmarkId', 'PersonId', 'TargetType', 'TargetId', 'CreatedAt']
  },
  AuditLog: {
    name: 'AuditLog',
    textCols: ['LogId', 'OfficeId', 'TargetId'],
    headers: ['LogId', 'Timestamp', 'ActorEmail', 'OfficeId', 'Action', 'TargetType', 'TargetId', 'Details']
  },
  AppMeta: {
    name: 'AppMeta',
    textCols: ['Key', 'Value'],
    headers: ['Key', 'Value', 'UpdatedAt']
  },
  Documents: {
    name: 'Documents',
    textCols: ['DocId', 'DocNo', 'ParentDocId', 'OfficeId', 'RefNo', 'InterventionId', 'DriveFileId', 'VisibleFrom', 'VisibleUntil'],
    headers: [
      'DocId', 'DocNo', 'ParentDocId', 'RecordKind', 'OfficeId',
      'Subject', 'FileName', 'Category', 'RefNo', 'IssueDate',
      'AddressedTo', 'Sender', 'InterventionId', 'CoordinatorEmail', 'CoordinatorName',
      'Description', 'Visibility', 'PubState', 'VisibleFrom', 'VisibleUntil',
      'AllowedGroups', 'AlternateUrl', 'DriveFileId', 'FileUrl', 'MimeType',
      'FileSize', 'NeedsReview', 'UploadedByName', 'UploadedByEmail', 'UploadedAt',
      'IsDeleted', 'UpdatedAt'
    ]
  },
  CategoryRequests: {
    name: 'CategoryRequests',
    textCols: ['RequestId', 'DocId'],
    headers: [
      'RequestId', 'DocId', 'RequestedName', 'RequestedByEmail',
      'Status', 'ResolvedName', 'ResolvedBy', 'ResolvedAt', 'CreatedAt'
    ]
  },
  Likes: {
    name: 'Likes',
    textCols: ['LikeId', 'DocId', 'PersonKey'],
    headers: ['LikeId', 'DocId', 'PersonKey', 'CreatedAt']
  },
  LetterActions: {
    name: 'LetterActions',
    textCols: ['ActionId', 'DocId', 'DocNo', 'DiaryNo', 'OfficeId', 'CoordinatorId', 'AssignedById'],
    headers: [
      'ActionId', 'DocId', 'DocNo', 'OfficeId', 'Kind', 'Subject',
      'CoordinatorId', 'CoordinatorEmail', 'CoordinatorName',
      'AssignedById', 'AssignedByEmail', 'AssignedByName',
      'DiaryNo', 'ReceivedOn', 'ReceivedBy', 'IsDO',
      'Priority', 'DueDate', 'AssignNote', 'State',
      'ReceiptWarning', 'ReceiptWarningNote',
      'AtrSummary', 'VerbalOrders', 'DelayReason',
      'AttachedDocNos', 'ReplyDocIds', 'NoLetterToAttach',
      'EmailPending', 'LastReminderAt', 'ClosedAt',
      'CreatedAt', 'UpdatedAt'
    ]
  },
  LetterHistory: {
    name: 'LetterHistory',
    textCols: ['HistoryId', 'ActionId', 'DocId', 'StepNo'],
    headers: [
      'HistoryId', 'ActionId', 'DocId', 'StepNo', 'EventType',
      'ActorEmail', 'ActorName', 'Note', 'VerbalOrders',
      'DelayReason', 'LetterDocNos', 'AttachedDocNos',
      'Visibility', 'CreatedAt'
    ]
  },
  DiaryRegister: {
    name: 'DiaryRegister',
    textCols: ['DiaryId', 'OfficeId', 'Year', 'DiaryNo', 'DocId', 'DocNo', 'LetterNo'],
    headers: [
      'DiaryId', 'OfficeId', 'Year', 'DiaryNo', 'Kind',
      'ReceivedOn', 'Mode', 'DocId', 'DocNo',
      'LetterNo', 'LetterDate', 'FromSender', 'Subject',
      'MarkedTo', 'CreatedBy', 'CreatedAt', 'UpdatedAt'
    ]
  },
  DespatchRegister: {
    name: 'DespatchRegister',
    textCols: ['DespatchId', 'OfficeId', 'Year', 'DespatchNo', 'DocId', 'DocNo', 'LetterNo'],
    headers: [
      'DespatchId', 'OfficeId', 'Year', 'DespatchNo', 'OfficePrefix',
      'DocId', 'DocNo', 'ActionId', 'LetterNo', 'Subject',
      'AddressedTo', 'Priority', 'ApprovedBy', 'ApprovedAt',
      'IssueByDate', 'IssuedOn', 'Mode', 'IssuedBy',
      'SoftCopyFileId', 'SoftCopyUrl', 'SignedFileId', 'SignedUrl',
      'Status', 'CreatedAt', 'UpdatedAt'
    ]
  },
  LetterSources: {
    name: 'LetterSources',
    textCols: ['SourceId', 'DocId', 'FileId', 'OfficeId'],
    headers: [
      'SourceId', 'DocId', 'FileId', 'OfficeId', 'SenderKey',
      'Language', 'SourceJson', 'CreatedBy', 'CreatedAt', 'UpdatedAt'
    ]
  },
  Addressees: {
    name: 'Addressees',
    textCols: ['AddresseeId', 'SeniorityOrder'],
    headers: [
      'AddresseeId', 'SeniorityOrder', 'OfficeName',
      'ForActionDefault', 'IsBlockGroup', 'Active', 'UpdatedAt'
    ]
  },
  Directory: {
    name: 'Directory',
    textCols: ['EntryId', 'Group', 'Block', 'UDISE', 'WhatsAppNo'],
    headers: [
      'EntryId', 'Group', 'FullName', 'SchoolOrOffice', 'Block',
      'UDISE', 'WhatsAppNo', 'Email', 'AccessStatus', 'Active',
      'UpdatedBy', 'UpdatedAt'
    ]
  },
  Blocks: {
    name: 'Blocks',
    textCols: ['BlockId'],
    headers: ['BlockId', 'BlockName', 'SortOrder']
  }
};

const CHAMBA_BLOCKS = [
  'Banikhet', 'Bharmour', 'Chamba', 'Chowari', 'Garola',
  'Gehra', 'Hardaspura', 'Kalhel', 'Kiani', 'Mehla',
  'Pangi', 'Salooni', 'Sihunta', 'Sundla', 'Tissa'
];

/**
 * Pilot office seed definitions:
 * DPO-cum-Deputy Director (Quality), DIET Saru, and 15 BPO + BEEO block pairs
 * covering all 15 Educational Blocks of District Chamba, Himachal Pradesh.
 */
function getSeedOffices_() {
  const district = [
    {
      OfficeId: 'off-dpo-chamba',
      OfficeName: 'DPO-cum-Deputy Director (Quality), Samagra Shiksha Chamba',
      ShortName: 'DPO Chamba',
      OfficeType: 'District',
      BlockName: 'District HQ',
      ParentOfficeId: '',
      Code: 'DPO-CBA',
      PrimaryColor: '#132a2e',
      AccentColor: '#b5452e',
      LetterheadTitle: 'Office of the District Project Officer-cum-Deputy Director (Quality)',
      LetterheadSubtitle: 'Samagra Shiksha · District Chamba, Himachal Pradesh',
      Address: 'Located at DIET Campus, Saru, Distt. Chamba (H.P.) 176314'
    },
    {
      OfficeId: 'off-diet-saru',
      OfficeName: 'DIET Saru (Chamba)',
      ShortName: 'DIET Saru',
      OfficeType: 'DIET',
      BlockName: 'District HQ',
      ParentOfficeId: 'off-dpo-chamba',
      Code: 'DIET-SRU',
      PrimaryColor: '#1e3a5f',
      AccentColor: '#c26d2d',
      LetterheadTitle: 'District Institute of Education and Training (DIET)',
      LetterheadSubtitle: 'Saru, District Chamba, Himachal Pradesh',
      Address: 'V.P.O. Saru, Tehsil & Distt. Chamba (H.P.) 176314'
    }
  ];

  const blocks = [
    'Banikhet',
    'Bharmour',
    'Chamba',
    'Chowari',
    'Garola',
    'Gehra',
    'Hardaspura',
    'Kalhel',
    'Kiani',
    'Mehla',
    'Pangi',
    'Salooni',
    'Sihunta',
    'Sundla',
    'Tissa'
  ];

  const blockOffices = [];
  blocks.forEach(function (blk, idx) {
    const num = String(idx + 1).padStart(2, '0');
    const slug = blk.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    blockOffices.push({
      OfficeId: 'off-bpo-' + num,
      OfficeName: 'BPO ' + blk,
      ShortName: 'BPO ' + blk,
      OfficeType: 'BPO',
      BlockName: blk,
      ParentOfficeId: 'off-dpo-chamba',
      Code: 'BPO-' + num + '-' + slug.slice(0, 4).toUpperCase(),
      PrimaryColor: '#1b4332',
      AccentColor: '#a47148',
      LetterheadTitle: 'Office of the Block Project Officer (Samagra Shiksha)',
      LetterheadSubtitle: 'Education Block ' + blk + ', District Chamba (H.P.)',
      Address: 'Educational Block ' + blk + ', Distt. Chamba, Himachal Pradesh'
    });
    blockOffices.push({
      OfficeId: 'off-beeo-' + num,
      OfficeName: 'BEEO ' + blk,
      ShortName: 'BEEO ' + blk,
      OfficeType: 'BEEO',
      BlockName: blk,
      ParentOfficeId: 'off-dpo-chamba',
      Code: 'BEEO-' + num + '-' + slug.slice(0, 4).toUpperCase(),
      PrimaryColor: '#2d3a4b',
      AccentColor: '#9a3412',
      LetterheadTitle: 'Office of the Block Elementary Education Officer',
      LetterheadSubtitle: 'Education Block ' + blk + ', District Chamba (H.P.)',
      Address: 'Educational Block ' + blk + ', Distt. Chamba, Himachal Pradesh'
    });
  });

  return district.concat(blockOffices);
}

const DEFAULT_CATEGORIES = [
  'Circulars & Instructions',
  'Academic & Training',
  'FLN & Pedagogy',
  'Finance & Grants',
  'Infrastructure & Civil Works',
  'Meetings & Proceedings',
  'Staff & Establishment',
  'Miscellaneous'
];
