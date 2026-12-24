/*
 * DakMitra — Interactive Demo Dataset
 * Mirrors the exact normalized Google Sheets schema (Offices, People, Memberships,
 * Interventions, InwardRegister, OutwardRegister, DispatchRecipients,
 * VerbalDirections, Drafts). Used when site-config.js API_URL is blank.
 */
(function () {
  function isoDaysFromToday(delta) {
    const d = new Date();
    d.setDate(d.getDate() + delta);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  const blockNames = [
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

  const offices = [
    {
      OfficeId: 'off-dpo-chamba',
      OfficeName: 'DPO-cum-Deputy Director (Quality), Samagra Shiksha Chamba',
      ShortName: 'DPO Chamba',
      OfficeType: 'District',
      BlockName: 'District HQ',
      Code: 'DPO-CBA',
      PrimaryColor: '#132a2e',
      AccentColor: '#b5452e',
      LetterheadTitle: 'Office of the District Project Officer-cum-Deputy Director (Quality)',
      LetterheadSubtitle: 'Samagra Shiksha · District Chamba, Himachal Pradesh',
      Address: 'DIET Campus, Saru, District Chamba (H.P.) 176314',
      Phone: '01899-222XXX',
      Email: 'dpo-chamba-hp@example.gov.in',
      LogoUrl: 'icons/logo-192.png'
    },
    {
      OfficeId: 'off-diet-saru',
      OfficeName: 'DIET Saru (Chamba)',
      ShortName: 'DIET Saru',
      OfficeType: 'DIET',
      BlockName: 'District HQ',
      Code: 'DIET-SRU',
      PrimaryColor: '#1d3c5e',
      AccentColor: '#c26d2d',
      LetterheadTitle: 'District Institute of Education and Training (DIET)',
      LetterheadSubtitle: 'Saru, District Chamba, Himachal Pradesh',
      Address: 'V.P.O. Saru, Tehsil & Distt. Chamba (H.P.) 176314',
      Phone: '01899-223XXX',
      Email: 'diet-saru-hp@example.gov.in',
      LogoUrl: 'icons/logo-192.png'
    }
  ];

  blockNames.forEach((blk, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const slug = blk.slice(0, 4).toUpperCase();
    offices.push({
      OfficeId: `off-bpo-${num}`,
      OfficeName: `BPO ${blk}`,
      ShortName: `BPO ${blk}`,
      OfficeType: 'BPO',
      BlockName: blk,
      Code: `BPO-${num}-${slug}`,
      PrimaryColor: '#1b4332',
      AccentColor: '#9c6644',
      LetterheadTitle: 'Office of the Block Project Officer (Samagra Shiksha)',
      LetterheadSubtitle: `Education Block ${blk}, District Chamba (H.P.)`,
      Address: `Educational Block ${blk}, Distt. Chamba, Himachal Pradesh`,
      Phone: '',
      Email: '',
      LogoUrl: 'icons/logo-192.png'
    });
    offices.push({
      OfficeId: `off-beeo-${num}`,
      OfficeName: `BEEO ${blk}`,
      ShortName: `BEEO ${blk}`,
      OfficeType: 'BEEO',
      BlockName: blk,
      Code: `BEEO-${num}-${slug}`,
      PrimaryColor: '#2c3a4b',
      AccentColor: '#a23b26',
      LetterheadTitle: 'Office of the Block Elementary Education Officer',
      LetterheadSubtitle: `Education Block ${blk}, District Chamba (H.P.)`,
      Address: `Educational Block ${blk}, Distt. Chamba, Himachal Pradesh`,
      Phone: '',
      Email: '',
      LogoUrl: 'icons/logo-192.png'
    });
  });

  const interventions = [
    {
      InterventionId: 'int-fln',
      OfficeId: 'off-dpo-chamba',
      Code: 'FLN',
      Name: 'FLN & NIPUN Bharat',
      CoordinatorName: 'Dr. Kavita Thakur',
      CoordinatorEmail: 'kavita@example.gov.in',
      AssistantName: 'Ramesh Kumar',
      AssistantEmail: 'ramesh@example.gov.in',
      DriveFolderId: 'folder-demo-fln',
      Description: 'Foundational Literacy & Numeracy workshops, TLMs, and block review visits.'
    },
    {
      InterventionId: 'int-ict',
      OfficeId: 'off-dpo-chamba',
      Code: 'ICT',
      Name: 'ICT & Smart Classrooms',
      CoordinatorName: 'Sanjay Verma',
      CoordinatorEmail: 'sanjay@example.gov.in',
      AssistantName: 'Meena Devi',
      AssistantEmail: 'meena@example.gov.in',
      DriveFolderId: 'folder-demo-ict',
      Description: 'Smart board installation, digital labs, and hardware maintenance reports.'
    },
    {
      InterventionId: 'int-civil',
      OfficeId: 'off-dpo-chamba',
      Code: 'CW',
      Name: 'Civil Works & Infrastructure',
      CoordinatorName: 'Vikram Sharma',
      CoordinatorEmail: 'vikram@example.gov.in',
      AssistantName: 'Sunita Kumari',
      AssistantEmail: 'sunita@example.gov.in',
      DriveFolderId: 'folder-demo-civil',
      Description: 'Additional classrooms, drinking water, toilets, and UC submission.'
    },
    {
      InterventionId: 'int-trng',
      OfficeId: 'off-diet-saru',
      Code: 'TRG',
      Name: 'In-Service Teacher Training',
      CoordinatorName: 'Anil Mahajan',
      CoordinatorEmail: 'anil@example.gov.in',
      AssistantName: 'Priya Rana',
      AssistantEmail: 'priya@example.gov.in',
      DriveFolderId: 'folder-demo-trg',
      Description: 'Annual training calendar, DIET modules, and attendance rosters.'
    },
    {
      InterventionId: 'int-d-fln',
      OfficeId: 'off-bpo-03',
      Code: 'B-FLN',
      Name: 'Block FLN Monitoring',
      CoordinatorName: 'Harish Chander',
      CoordinatorEmail: 'harish@example.gov.in',
      AssistantName: 'Reena Devi',
      AssistantEmail: 'reena@example.gov.in',
      DriveFolderId: 'folder-demo-bfln',
      Description: 'Cluster mentoring visits and primary classroom readiness checks.'
    }
  ];

  const people = [
    { PersonId: 'usr-01', FullName: 'Atul Kumar Mahajan', Email: 'demo@dakmitra.in', Phone: '98160-XXXXX', Designation: 'District Coordinator', Role: 'Admin', OfficeIds: ['off-dpo-chamba', 'off-diet-saru'] },
    { PersonId: 'usr-02', FullName: 'Dr. Kavita Thakur', Email: 'kavita@example.gov.in', Phone: '94180-XXXXX', Designation: 'FLN Coordinator', Role: 'Coordinator', OfficeIds: ['off-dpo-chamba'] },
    { PersonId: 'usr-03', FullName: 'Ramesh Kumar', Email: 'ramesh@example.gov.in', Phone: '98050-XXXXX', Designation: 'Dealing Assistant', Role: 'Assistant', OfficeIds: ['off-dpo-chamba'] },
    { PersonId: 'usr-04', FullName: 'Sanjay Verma', Email: 'sanjay@example.gov.in', Phone: '94184-XXXXX', Designation: 'ICT Coordinator', Role: 'Coordinator', OfficeIds: ['off-dpo-chamba', 'off-diet-saru'] },
    { PersonId: 'usr-05', FullName: 'Meena Devi', Email: 'meena@example.gov.in', Phone: '98166-XXXXX', Designation: 'Diary & Dispatch Clerk', Role: 'Clerk', OfficeIds: ['off-dpo-chamba'] },
    { PersonId: 'usr-06', FullName: 'Anil Mahajan', Email: 'anil@example.gov.in', Phone: '94181-XXXXX', Designation: 'Senior Lecturer', Role: 'Officer', OfficeIds: ['off-diet-saru'] }
  ];

  const inward = [
    {
      EntryId: 'inw-101',
      OfficeId: 'off-dpo-chamba',
      Year: '2026',
      DiaryNo: 'D-2026-141',
      ReceivedDate: isoDaysFromToday(-4),
      Mode: 'Email',
      SenderName: 'State Project Director',
      SenderOffice: 'SPO Samagra Shiksha, Shimla',
      LetterNo: 'SPO/SSA/FLN/2026/884',
      LetterDate: isoDaysFromToday(-5),
      Subject: 'Quarterly progress report of NIPUN Bharat baseline assessment across all 15 blocks',
      InterventionId: 'int-fln',
      Priority: 'Urgent',
      DueDate: isoDaysFromToday(1),
      AssignedToEmail: 'kavita@example.gov.in',
      Status: 'In Action',
      Visibility: 'Public',
      FileName: 'SPO_FLN_Baseline_884.pdf',
      FileUrl: '#demo-preview',
      ExtractedText: 'Subject: Quarterly progress report of NIPUN Bharat baseline assessment. All District Project Officers are requested to compile block-wise reading fluency and numeracy scores for Grade 1 to 3 and submit signed ATR on or before the due date. निपुण भारत आधारभूत मूल्यांकन रिपोर्ट सभी 15 शिक्षा खंडों से अपेक्षित है।',
      OcrSource: 'gemini-2.5-flash',
      OcrReviewedBy: 'meena@example.gov.in',
      OcrReviewedAt: isoDaysFromToday(-4),
      Remarks: 'Sent to all 15 BPOs for block compilation.'
    },
    {
      EntryId: 'inw-102',
      OfficeId: 'off-dpo-chamba',
      Year: '2026',
      DiaryNo: 'D-2026-142',
      ReceivedDate: isoDaysFromToday(-2),
      Mode: 'Post',
      SenderName: 'Director Elementary Education',
      SenderOffice: 'Directorate of Elementary Education, HP',
      LetterNo: 'EDN-ELE(III)-2026/312',
      LetterDate: isoDaysFromToday(-6),
      Subject: 'Verification of smart classroom UPS battery replacement bills under ICT grant',
      InterventionId: 'int-ict',
      Priority: 'Time-bound',
      DueDate: isoDaysFromToday(-1),
      AssignedToEmail: 'sanjay@example.gov.in',
      Status: 'Needs Review',
      Visibility: 'Internal',
      FileName: 'UPS_Verification_312.jpg',
      FileUrl: '#demo-preview',
      ExtractedText: 'It has come to notice that utilization certificates and stock entry verification certificates for ICT lab UPS batteries in Chowari, Salooni and Tissa blocks remain pending. Please verify physically and submit countersigned voucher copies.',
      OcrSource: 'gemini-2.5-flash',
      OcrReviewedBy: '',
      OcrReviewedAt: '',
      Remarks: 'AI OCR pre-filled — awaiting clerk verification.'
    },
    {
      EntryId: 'inw-103',
      OfficeId: 'off-diet-saru',
      Year: '2026',
      DiaryNo: 'DIET-2026-064',
      ReceivedDate: isoDaysFromToday(-1),
      Mode: 'By hand',
      SenderName: 'Principal SCERT Solan',
      SenderOffice: 'SCERT Solan, H.P.',
      LetterNo: 'SCERT/TRG/2026/55',
      LetterDate: isoDaysFromToday(-3),
      Subject: 'Nomination of 4 Master Trainers for Mathematics Pedagogy Workshop at Solan',
      InterventionId: 'int-trng',
      Priority: 'Immediate',
      DueDate: isoDaysFromToday(2),
      AssignedToEmail: 'anil@example.gov.in',
      Status: 'Logged',
      Visibility: 'Public',
      FileName: 'SCERT_Maths_Workshop_55.pdf',
      FileUrl: '#demo-preview',
      ExtractedText: 'Nominate four mathematics faculty / BRCC resource persons from District Chamba for the 5-day residential workshop on experiential numeracy at SCERT Solan.',
      OcrSource: 'gemini-2.5-flash',
      OcrReviewedBy: 'anil@example.gov.in',
      OcrReviewedAt: isoDaysFromToday(-1),
      Remarks: 'Faculty list to be approved by Principal.'
    }
  ];

  const outward = [
    {
      DispatchId: 'out-201',
      OfficeId: 'off-dpo-chamba',
      Year: '2026',
      DispatchNo: 'OUT-2026-309',
      DispatchDate: isoDaysFromToday(-6),
      Format: 'Letter',
      RefNo: 'SSA/CBA/FLN/2026/309',
      Subject: 'Submission of Block-wise NIPUN Bharat Baseline Data & Action Plan',
      InterventionId: 'int-fln',
      Priority: 'Urgent',
      ReplyDueDate: isoDaysFromToday(-2),
      Mode: 'Portal + Email',
      Visibility: 'Public',
      Summary: 'Reminder to all pilot blocks to submit verified Grade 1–3 FLN baseline sheets.',
      BodyText: 'In reference to SPO Shimla letter no. SPO/SSA/FLN/2026/884, you are requested to submit verified block-wise NIPUN Bharat baseline assessment data in the prescribed Excel sheet.\n\n1. Ensure every cluster head teacher signs the compiled sheet.\n2. Upload scanned forwarding copy directly via DakMitra.\n3. Highlight schools requiring remedial reading camps.',
      ApprovedBy: 'demo@dakmitra.in',
      ApprovedAt: isoDaysFromToday(-6),
      recipients: [
        { RowId: 'rcp-1', DispatchId: 'out-201', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-bpo-02', RecipientName: 'BPO Bharmour', Status: 'Accepted', ReceivedAt: isoDaysFromToday(-6), RepliedAt: isoDaysFromToday(-3), ReplyNote: 'Submitted all 42 GPS records.', DecisionNote: 'Complete and verified.' },
        { RowId: 'rcp-2', DispatchId: 'out-201', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-bpo-04', RecipientName: 'BPO Chowari', Status: 'Replied', ReceivedAt: isoDaysFromToday(-5), RepliedAt: isoDaysFromToday(-1), ReplyNote: 'Attached signed summary PDF.' },
        { RowId: 'rcp-3', DispatchId: 'out-201', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-bpo-03', RecipientName: 'BPO Chamba', Status: 'Received', ReceivedAt: isoDaysFromToday(-4), RepliedAt: '', ReplyNote: '' },
        { RowId: 'rcp-4', DispatchId: 'out-201', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-bpo-11', RecipientName: 'BPO Pangi', Status: 'Sent', ReceivedAt: '', RepliedAt: '', ReplyNote: '' },
        { RowId: 'rcp-5', DispatchId: 'out-201', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-bpo-12', RecipientName: 'BPO Salooni', Status: 'Returned', ReceivedAt: isoDaysFromToday(-5), RepliedAt: isoDaysFromToday(-3), ReplyNote: 'Draft scan attached without BEEO seal.', DecisionNote: 'Please re-upload with signature and seal.' }
      ]
    },
    {
      DispatchId: 'out-202',
      OfficeId: 'off-dpo-chamba',
      Year: '2026',
      DispatchNo: 'OUT-2026-310',
      DispatchDate: isoDaysFromToday(-1),
      Format: 'Office Order',
      RefNo: 'SSA/CBA/TRG/2026/310',
      Subject: 'Constitution of District Quality Monitoring Team for Winter School Visits',
      InterventionId: 'int-fln',
      Priority: 'Ordinary',
      ReplyDueDate: isoDaysFromToday(5),
      Mode: 'Portal + Email',
      Visibility: 'Public',
      Summary: 'Team schedule covering cluster visits across Mehla, Chamba, and Chowari blocks.',
      BodyText: 'The following officers/coordinators are hereby deputed to conduct supportive supervision visits to selected elementary schools during the upcoming month and upload brief visit notes under the concerned intervention folder.',
      ApprovedBy: 'demo@dakmitra.in',
      ApprovedAt: isoDaysFromToday(-1),
      recipients: [
        { RowId: 'rcp-6', DispatchId: 'out-202', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-diet-saru', RecipientName: 'DIET Saru', Status: 'Received', ReceivedAt: isoDaysFromToday(-1), RepliedAt: '' },
        { RowId: 'rcp-7', DispatchId: 'out-202', SenderOfficeId: 'off-dpo-chamba', RecipientOfficeId: 'off-beeo-10', RecipientName: 'BEEO Mehla', Status: 'Sent', ReceivedAt: '', RepliedAt: '' }
      ]
    },
    {
      DispatchId: 'out-203',
      OfficeId: 'off-diet-saru',
      Year: '2026',
      DispatchNo: 'DIET-OUT-2026-088',
      DispatchDate: isoDaysFromToday(-3),
      Format: 'Office Memorandum',
      RefNo: 'DIET/SRU/2026/088',
      Subject: 'Revised Venue & Timing for Block Resource Coordinator Orientation',
      InterventionId: 'int-trng',
      Priority: 'Immediate',
      ReplyDueDate: isoDaysFromToday(1),
      Mode: 'Portal + Email',
      Visibility: 'Public',
      Summary: 'Orientation shifted to Conference Hall 2, DIET Saru at 10:00 AM sharp.',
      BodyText: 'All concerned Block Project Officers and BRCCs are informed that the orientation meeting stands shifted to Conference Hall 2, DIET Saru. Participants are requested to bring updated school enrolment registers.',
      ApprovedBy: 'anil@example.gov.in',
      ApprovedAt: isoDaysFromToday(-3),
      recipients: [
        { RowId: 'rcp-8', DispatchId: 'out-203', SenderOfficeId: 'off-diet-saru', RecipientOfficeId: 'off-bpo-03', RecipientName: 'BPO Chamba', Status: 'Accepted', ReceivedAt: isoDaysFromToday(-2), RepliedAt: isoDaysFromToday(-2), ReplyNote: 'Noted.' },
        { RowId: 'rcp-9', DispatchId: 'out-203', SenderOfficeId: 'off-diet-saru', RecipientOfficeId: 'off-bpo-15', RecipientName: 'BPO Tissa', Status: 'Sent', ReceivedAt: '', RepliedAt: '' }
      ]
    }
  ];

  const verbal = [
    {
      DirectionId: 'vrb-1',
      OfficeId: 'off-dpo-chamba',
      WhoName: 'Ramesh Kumar',
      WhoEmail: 'ramesh@example.gov.in',
      What: 'Call BPO Salooni and Pangi regarding pending FLN baseline sheet before 4 PM review.',
      DueDate: isoDaysFromToday(0),
      Priority: 'Immediate',
      InterventionId: 'int-fln',
      Status: 'Open'
    },
    {
      DirectionId: 'vrb-2',
      OfficeId: 'off-dpo-chamba',
      WhoName: 'Sanjay Verma',
      WhoEmail: 'sanjay@example.gov.in',
      What: 'Compile list of schools with non-functional smart board UPS batteries for DPO briefing.',
      DueDate: isoDaysFromToday(-1),
      Priority: 'Urgent',
      InterventionId: 'int-ict',
      Status: 'Open'
    },
    {
      DirectionId: 'vrb-3',
      OfficeId: 'off-dpo-chamba',
      WhoName: 'Meena Devi',
      WhoEmail: 'meena@example.gov.in',
      What: 'Scan and log the signed UC file received from Civil Works junior engineer.',
      DueDate: isoDaysFromToday(1),
      Priority: 'Ordinary',
      InterventionId: 'int-civil',
      Status: 'Open'
    },
    {
      DirectionId: 'vrb-4',
      OfficeId: 'off-diet-saru',
      WhoName: 'Priya Rana',
      WhoEmail: 'priya@example.gov.in',
      What: 'Prepare attendance register for SCERT Mathematics Pedagogy nominations.',
      DueDate: isoDaysFromToday(2),
      Priority: 'Ordinary',
      InterventionId: 'int-trng',
      Status: 'Open'
    }
  ];

  const drafts = [
    {
      DraftId: 'dft-1',
      OfficeId: 'off-dpo-chamba',
      Format: 'D.O. Letter',
      InterventionId: 'int-fln',
      Subject: 'Expediting Pending NIPUN Bharat Assessment Submissions',
      AddresseeText: 'Shri/Smt. Block Project Officer,\nEducation Block Salooni & Pangi, Distt. Chamba (H.P.)',
      CopyToText: '1. Deputy Director Elementary Education, Chamba (for information).\n2. FLN Coordinator, DIET Saru.',
      BodyText: 'Dear Shri/Smt.,\n\nI am writing to draw your personal attention to the pending submission of Grade 1–3 FLN baseline sheets from your block, despite our earlier circular dated six days ago.\n\nSince the consolidated district report must be sent to the State Project Office, Shimla this week, I shall be grateful if you could ensure the verified sheets are uploaded via DakMitra by tomorrow evening.\n\nWith regards,\nYours sincerely,',
      SignatoryName: 'Atul Kumar Mahajan',
      SignatoryDesignation: 'District Project Officer-cum-Deputy Director (Quality)',
      Status: 'Pending Approval',
      AiModel: 'Demo Template',
      ApprovedBy: '',
      ApprovedAt: ''
    }
  ];

  window.DAKMITRA_DEMO = {
    offices,
    interventions,
    people,
    inward,
    outward,
    verbal,
    drafts,
    categories: [
      'Circulars & Instructions',
      'Academic & Training',
      'FLN & Pedagogy',
      'Finance & Grants',
      'Infrastructure & Civil Works',
      'Meetings & Proceedings',
      'Staff & Establishment',
      'Miscellaneous'
    ]
  };
})();
