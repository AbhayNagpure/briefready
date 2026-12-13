import {
  contentLanguageSchema,
  type ContentLanguage,
} from '../../../api/src/contracts/http/common.js';

export type { ContentLanguage };

export const LANGUAGE_STORAGE_KEY = 'briefready-language';

export const resolveLanguage = (
  value: string | null | undefined,
): ContentLanguage => (value === 'hinglish' ? 'hinglish' : 'english');

export const readInitialLanguage = (): ContentLanguage => {
  if (typeof document !== 'undefined') {
    const documentLanguage = contentLanguageSchema.safeParse(
      document.documentElement.dataset.language,
    );
    if (documentLanguage.success) {
      return documentLanguage.data;
    }
  }

  if (typeof window === 'undefined') {
    return 'english';
  }

  try {
    return resolveLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'english';
  }
};

export const applyLanguage = (language: ContentLanguage): void => {
  document.documentElement.lang = language === 'hinglish' ? 'en-IN' : 'en';
  document.documentElement.dataset.language = language;

  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // The selected language still works for this session when storage is blocked.
  }
};

const english = {
  header: {
    newBrief: 'New project',
    languageLabel: 'Language',
    english: 'English',
    hinglish: 'Hinglish',
    switchToDark: 'Use dark mode',
    switchToLight: 'Use light mode',
  },
  input: {
    useExample: 'Example',
    replaceExample: 'Replace what you wrote with the example?',
    roleMenuLabel: 'Choose who is writing',
    freelancer: 'Freelancer',
    client: 'Client',
    privacy:
      'Drafts are saved on this device. Requests may be processed by Groq, Gemini or OpenRouter. Do not include confidential client details.',
    loadingAnnouncement: 'Working on your request',
  },
  draft: {
    saving: 'Saving…',
    saved: 'Saved on this device',
    saveFailed: 'Not saved. Keep this page open and try again.',
  },
  role: {
    freelancer: {
      heading: 'Clarity before you build.',
      subtitle: "Turn your client's words into a clear project plan.",
      inputLabel: 'Client request',
      placeholder: "Paste your client's request here...",
      helperText: 'Paste the request as your client sent it.',
      buttonLabel: 'Analyze request',
      loadingLabel: 'Checking request',
      exampleRequest:
        'I need a modern portfolio website to showcase my video editing work. My budget is ₹15,000.',
    },
    client: {
      heading: "Let's plan your project.",
      subtitle:
        "Tell us what you want to build. We'll help you work out the details.",
      inputLabel: 'Your project',
      placeholder: 'Describe what you want to build in your own words...',
      helperText: 'Share what you know. You can decide the rest later.',
      buttonLabel: 'Create my brief',
      loadingLabel: 'Creating brief',
      exampleRequest:
        'I want a website for my home bakery where people can see cakes and ask about custom orders. My budget is ₹30,000 and I need it in six weeks.',
    },
  },
  workspace: {
    title: 'Your project plan',
    languageNotice: (resultLanguage: string, selectedLanguage: string) =>
      `This brief is in ${resultLanguage}. Changing the language will not change it. Start a new brief to create ${selectedLanguage} content.`,
  },
  requirements: {
    originalRequest: 'Original request',
    expandOriginalRequest: 'Expand original request',
    collapseOriginalRequest: 'Collapse original request',
    understood: 'What we found',
    confirmed: 'Confirmed',
    unclear: 'Needs an answer',
    missing: 'Not shared',
    empty: 'Nothing here',
    viewSource: 'View source',
    viewSources: (count: number) => `View ${count} sources`,
    originalSource: 'From the original request',
    answerSource: 'From a client answer',
    pendingValue: 'To be confirmed',
  },
  output: {
    answerQuestions: () => 'Answer questions',
    copy: 'Copy',
    copied: 'Copied',
    brief: 'Brief',
    deliverables: 'Work list',
    questions: 'Questions',
    scopePlan: 'Scope plan',
    readiness: 'Readiness',
    ready: 'Ready',
    edited: 'Edited by you',
    incomplete: 'Incomplete',
    unclear: 'Needs an answer',
    missing: 'Not shared',
    copyError: 'Copy did not work. Select the text and copy it.',
    noDeliverables: 'No confirmed work items yet.',
    noQuestions: 'No open questions.',
    sectionsLabel: 'Project plan sections',
    copiedAnnouncement: 'Copied to the clipboard',
    copyFailedAnnouncement: 'Could not copy this section',
    edit: 'Edit',
    done: 'Done',
    editField: (label: string) => `Edit ${label}`,
    finishEditing: (label: string) => `Finish editing ${label}`,
    groupProgress: (ready: number, total: number) =>
      `${ready} of ${total} ready`,
    notDecided: 'Not decided yet',
    priority: 'Priority',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
    question: (index: number) => `Question ${index}`,
    deliverableName: 'Work item name',
    deliverableDescription: 'Work item details',
    markComplete: (name: string) => `Mark ${name} complete`,
  },
  clarification: {
    review: 'Review your brief',
    reviewDescription:
      'Check the updated plan. You can answer more questions or accept it as it is.',
    preparing: 'Preparing your next question',
    retry: 'Try again',
    resume: 'Answer more',
    accept: 'Accept brief',
    complete: 'Brief accepted',
    questionUnavailable: 'This question is no longer available.',
    questionNumber: (current: number) => `Question ${current}`,
    finish: 'Review brief',
    close: 'Close',
    skipped: 'Skipped — this stays open.',
    change: 'Change',
    back: 'Back',
    updating: 'Updating brief',
    update: 'Update brief',
    questionCount: (current: number, total: number) =>
      `Question ${current} of ${total}`,
    high: 'High impact',
    medium: 'Medium impact',
    low: 'Low impact',
    progress: 'Question progress',
    choices: 'Possible answers',
    answer: 'Your answer',
    writeOwnAnswer: 'Write my own answer',
    answerPlaceholder: 'Type an answer, or choose an option',
    skip: 'Skip',
    saveChange: 'Save change',
    reviewAnswers: 'Review answers',
    next: 'Next',
  },
  negotiation: {
    title: 'Plan the scope',
    description:
      'Compare practical ways to organise the confirmed work. Your original requirements stay unchanged.',
    create: 'Create options',
    creating: 'Creating options',
    tryAgain: 'Try again',
    findings: 'Things to check',
    potentialConflict: 'Potential conflict',
    missingInformation: 'Missing information',
    noFindings: 'No clear conflict was found in the shared details.',
    noConfirmedWork: 'Confirm at least one work item before planning scope.',
    missingBudget: 'Budget is still open.',
    missingDeadline: 'Deadline is still open.',
    alternatives: 'Scope options',
    option: (index: number) => `Option ${index}`,
    chooseOption: 'Customise this option',
    selectedOption: 'Selected option',
    essential: 'Essential',
    optional: 'Optional',
    deferred: 'Deferred',
    noItems: 'No items',
    tradeoffs: 'Trade-offs',
    benefit: 'Benefit',
    compromise: 'Compromise',
    originalScope: 'Original requested scope',
    customise: 'Customise scope',
    moveTo: 'Priority',
    draft: 'Draft',
    awaiting: 'Awaiting client approval',
    agreedStatus: 'Agreed',
    statusLabel: 'Proposal status',
    copyProposal: 'Copy proposal',
    copiedProposal: 'Proposal copied',
    markSent: 'Mark as sent',
    markedSent: 'Marked as sent',
    copyFailed: 'Copy did not work. Please try again.',
    agree: 'Mark as agreed',
    confirmAgreement: 'Confirm agreed scope?',
    confirmAgreementDescription:
      'Only confirm after the client has approved this exact scope.',
    cancel: 'Cancel',
    confirm: 'Confirm agreement',
    applying: 'Saving agreement',
    approved: 'Approved scope',
    approvedDescription:
      'This priority plan is approved. The original client requirements and evidence are unchanged.',
    refresh: 'Create new options',
  },
  readiness: {
    title: 'Project readiness',
    description:
      'Review open decisions and agree how each in-scope work item will be accepted.',
    check: 'Check readiness',
    checking: 'Checking readiness',
    retry: 'Try again',
    blocked: 'Blocked',
    needsReview: 'Needs criteria approval',
    ready: 'Ready to start',
    blocking: 'Resolve before starting',
    nonBlocking: 'Can be decided later',
    noBlocking: 'No blocking decisions.',
    noNonBlocking: 'No other open decisions.',
    blockingReason: 'This decision can change the work or delivery plan.',
    nonBlockingReason: 'This can stay open without stopping the agreed work.',
    resolve: 'Answer questions',
    criteria: 'Acceptance criteria',
    criterion: (index: number) => `Acceptance criterion ${index}`,
    noCriteria: 'No in-scope acceptance criteria are available yet.',
    approve: 'Approve criteria',
    confirmApproval: 'Approve these acceptance criteria?',
    confirmApprovalDescription:
      'Confirm that these checks clearly describe when each work item is accepted.',
    cancel: 'Cancel',
    confirm: 'Approve criteria',
    approving: 'Approving',
    approved: 'Criteria approved',
    approvedWithBlockers:
      'The criteria are approved, but the project remains blocked until the open decisions are resolved.',
    copyChecklist: 'Copy acceptance checklist',
    copiedChecklist: 'Checklist copied',
    copyFailed: 'Copy did not work. Please try again.',
  },
  dialog: {
    title: 'Start a new project?',
    description:
      'Your current brief, edits and saved draft will be removed from this device.',
    close: 'Close',
    keepEditing: 'Keep brief',
    newBrief: 'Start new project',
  },
  errors: {
    analysis: {
      'invalid-request': 'Check your request and try again.',
      'invalid-response': 'The result could not be read. Your request is safe.',
      network: 'Could not reach the server. Check your internet and try again.',
      'provider-rate-limit':
        'The AI service is busy. Your request is safe. Wait a moment and try again.',
      'rate-limit': 'Too many requests. Wait a moment and try again.',
      'revision-conflict': 'The request changed. Please try again.',
      'request-too-long':
        'Request is too long. Keep it within 30,000 characters.',
      server: 'The service is busy. Your request is safe. Try again soon.',
      'stale-readiness':
        'The readiness check is out of date. Create a new one.',
      'stale-scope': 'The scope options are out of date. Create them again.',
      'interview-state':
        'The request could not be continued. Please try again.',
      timeout:
        'The AI service took too long. Your request is safe. Please try again.',
    },
    clarification: {
      'invalid-request': 'Check your answers and try again.',
      'invalid-response': 'The update could not be read. Your draft is safe.',
      network: 'Could not reach the server. Your draft is safe.',
      'provider-rate-limit':
        'The AI service is busy. Your draft and answers are safe. Wait and try again.',
      'rate-limit': 'Too many requests. Wait a moment and try again.',
      'revision-conflict':
        'This brief changed before your answer was saved. Close the questions and try again.',
      'request-too-long':
        'Original request is too long. Keep it within 30,000 characters.',
      server: 'The service is busy. Your draft and answers are safe.',
      'stale-readiness':
        'The readiness check is out of date. Create a new one.',
      'stale-scope': 'The scope options are out of date. Create them again.',
      'interview-state':
        'No more questions can be opened from this point. Review your current brief.',
      timeout:
        'The AI service took too long. Your draft and answers are safe. Please try again.',
    },
    negotiation: {
      'invalid-request': 'This scope option is no longer valid.',
      'invalid-response':
        'The scope options could not be read. Your brief is unchanged.',
      network: 'Could not reach the server. Your brief is unchanged.',
      'provider-rate-limit':
        'The AI service is busy. Wait a moment and try again.',
      'rate-limit': 'Too many requests. Wait a moment and try again.',
      'revision-conflict': 'The brief changed. Create new scope options.',
      'request-too-long': 'The original request is too long.',
      server: 'Scope options are unavailable right now. Try again soon.',
      'stale-readiness':
        'The readiness check is out of date. Create a new one.',
      'stale-scope': 'The brief changed. Create new scope options.',
      'interview-state': 'Finish the current brief update and try again.',
      timeout: 'The AI service took too long. Try again.',
    },
    readiness: {
      'invalid-request': 'The current brief cannot be checked yet.',
      'invalid-response':
        'The readiness result could not be read. Your edits are unchanged.',
      network: 'Could not reach the server. Your criteria are unchanged.',
      'provider-rate-limit':
        'The AI service is busy. Wait a moment and try again.',
      'rate-limit': 'Too many requests. Wait a moment and try again.',
      'revision-conflict': 'The brief changed. Check readiness again.',
      'request-too-long': 'The original request is too long.',
      server: 'Readiness is unavailable right now. Try again soon.',
      'stale-readiness':
        'This readiness check is out of date. Check readiness again.',
      'stale-scope': 'The agreed scope changed. Check readiness again.',
      'interview-state': 'Finish the current brief update and try again.',
      timeout: 'The AI service took too long. Try again.',
    },
    unknownAnalysis: 'Could not check this request. Please try again.',
    unknownClarification: 'Could not update the brief. Your draft is safe.',
    unknownNegotiation: 'Could not update the scope. Your brief is unchanged.',
    unknownReadiness:
      'Could not update readiness. Your criteria are unchanged.',
  },
  briefFields: {
    groups: ['Project', 'Work', 'Delivery'],
    fields: {
      projectName: 'Project name',
      summary: 'Summary',
      objectives: 'Goals',
      targetAudience: 'Who will use it',
      scope: 'What is included',
      exclusions: 'Not included',
      functionality: 'Features',
      design: 'Design',
      content: 'Content',
      responsibilities: 'Who does what',
      constraints: 'Limits',
      timeline: 'Deadline',
      budget: 'Budget',
      successCriteria: 'Done when',
    },
  },
} as const;

const hinglish = {
  header: {
    newBrief: 'Naya project',
    languageLabel: 'Language',
    english: 'English',
    hinglish: 'Hinglish',
    switchToDark: 'Dark mode use karein',
    switchToLight: 'Light mode use karein',
  },
  input: {
    useExample: 'Example',
    replaceExample: 'Jo aapne likha hai use example se replace karein?',
    roleMenuLabel: 'Kaun likh raha hai',
    freelancer: 'Freelancer',
    client: 'Client',
    privacy:
      'Draft is device par save hota hai. Request Groq, Gemini ya OpenRouter process kar sakte hain. Confidential client details share na karein.',
    loadingAnnouncement: 'Aapki request check ho rahi hai',
  },
  draft: {
    saving: 'Save ho raha hai…',
    saved: 'Is device par save hai',
    saveFailed: 'Save nahi hua. Page open rakhein aur phir try karein.',
  },
  role: {
    freelancer: {
      heading: 'Build karne se pehle clarity.',
      subtitle: 'Client ki baat ko clear project plan mein badlein.',
      inputLabel: 'Client ki request',
      placeholder: 'Client ki request yahan paste karein...',
      helperText: 'Request waise hi paste karein jaise client ne bheji hai.',
      buttonLabel: 'Request check karein',
      loadingLabel: 'Request check ho rahi hai',
      exampleRequest:
        'Mujhe apna video editing work dikhane ke liye modern portfolio website chahiye. Mera budget ₹15,000 hai.',
    },
    client: {
      heading: 'Chaliye project plan karte hain.',
      subtitle:
        'Aap kya banana chahte hain batayein. Hum open details dhoondhenge.',
      inputLabel: 'Aapka project',
      placeholder: 'Aap kya banana chahte hain, apne words mein likhein...',
      helperText:
        'Jo pata hai woh batayein. Baaki baad mein decide kar sakte hain.',
      buttonLabel: 'Mera brief banayein',
      loadingLabel: 'Brief ban raha hai',
      exampleRequest:
        'Mujhe apni home bakery ke liye website chahiye jahan log cakes dekh saken aur custom order ke baare mein pooch saken. Budget ₹30,000 hai aur website six weeks mein chahiye.',
    },
  },
  workspace: {
    title: 'Aapka project plan',
    languageNotice: (resultLanguage: string, selectedLanguage: string) =>
      `Yeh brief ${resultLanguage} mein hai. Language badalne se yeh brief nahi badlega. ${selectedLanguage} content ke liye naya brief shuru karein.`,
  },
  requirements: {
    originalRequest: 'Original request',
    expandOriginalRequest: 'Original request expand karein',
    collapseOriginalRequest: 'Original request chhota karein',
    understood: 'Humein kya samjha',
    confirmed: 'Confirmed',
    unclear: 'Answer chahiye',
    missing: 'Nahi bataya',
    empty: 'Yahan kuch nahi hai',
    viewSource: 'Source dekhein',
    viewSources: (count: number) => `${count} sources dekhein`,
    originalSource: 'Original request se',
    answerSource: 'Client ke answer se',
    pendingValue: 'Baad mein decide karna hai',
  },
  output: {
    answerQuestions: () => 'Questions ka answer dein',
    copy: 'Copy',
    copied: 'Copy ho gaya',
    brief: 'Brief',
    deliverables: 'Kaam ki list',
    questions: 'Questions',
    scopePlan: 'Scope plan',
    readiness: 'Readiness',
    ready: 'Ready',
    edited: 'Aapne edit kiya',
    incomplete: 'Adhoora',
    unclear: 'Answer chahiye',
    missing: 'Nahi bataya',
    copyError: 'Copy nahi hua. Text select karke copy karein.',
    noDeliverables: 'Abhi koi confirmed work item nahi hai.',
    noQuestions: 'Koi open question nahi hai.',
    sectionsLabel: 'Project plan ke parts',
    copiedAnnouncement: 'Clipboard par copy ho gaya',
    copyFailedAnnouncement: 'Yeh section copy nahi hua',
    edit: 'Edit',
    done: 'Done',
    editField: (label: string) => `${label} edit karein`,
    finishEditing: (label: string) => `${label} ka edit complete karein`,
    groupProgress: (ready: number, total: number) =>
      `${total} mein se ${ready} ready`,
    notDecided: 'Abhi decide nahi hua',
    priority: 'Priority',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
    question: (index: number) => `Question ${index}`,
    deliverableName: 'Kaam ka naam',
    deliverableDescription: 'Kaam ki details',
    markComplete: (name: string) => `${name} complete mark karein`,
  },
  clarification: {
    review: 'Apna brief check karein',
    reviewDescription:
      'Updated plan check karein. Aap aur questions answer kar sakte hain ya brief accept kar sakte hain.',
    preparing: 'Agla question taiyar ho raha hai',
    retry: 'Phir try karein',
    resume: 'Aur answers dein',
    accept: 'Brief accept karein',
    complete: 'Brief accept ho gaya',
    questionUnavailable: 'Yeh question ab available nahi hai.',
    questionNumber: (current: number) => `Question ${current}`,
    finish: 'Brief check karein',
    close: 'Band karein',
    skipped: 'Skip kiya — yeh open rahega.',
    change: 'Badlein',
    back: 'Peechhe',
    updating: 'Brief update ho raha hai',
    update: 'Brief update karein',
    questionCount: (current: number, total: number) =>
      `Question ${current} of ${total}`,
    high: 'High impact',
    medium: 'Medium impact',
    low: 'Low impact',
    progress: 'Question progress',
    choices: 'Possible answers',
    answer: 'Aapka answer',
    writeOwnAnswer: 'Apna answer likhein',
    answerPlaceholder: 'Answer likhein ya option choose karein',
    skip: 'Skip',
    saveChange: 'Change save karein',
    reviewAnswers: 'Answers check karein',
    next: 'Next',
  },
  negotiation: {
    title: 'Scope plan karein',
    description:
      'Confirmed kaam ko organise karne ke practical options compare karein. Original requirements nahi badlenge.',
    create: 'Options banayein',
    creating: 'Options ban rahe hain',
    tryAgain: 'Phir try karein',
    findings: 'Yeh check karein',
    potentialConflict: 'Possible conflict',
    missingInformation: 'Missing information',
    noFindings: 'Shared details mein koi clear conflict nahi mila.',
    noConfirmedWork:
      'Scope plan karne se pehle kam se kam ek work item confirm karein.',
    missingBudget: 'Budget abhi open hai.',
    missingDeadline: 'Deadline abhi open hai.',
    alternatives: 'Scope options',
    option: (index: number) => `Option ${index}`,
    chooseOption: 'Is option ko customise karein',
    selectedOption: 'Selected option',
    essential: 'Zaroori',
    optional: 'Optional',
    deferred: 'Baad mein',
    noItems: 'Koi item nahi',
    tradeoffs: 'Faayde aur compromises',
    benefit: 'Faayda',
    compromise: 'Compromise',
    originalScope: 'Original requested scope',
    customise: 'Scope customise karein',
    moveTo: 'Priority',
    draft: 'Draft',
    awaiting: 'Client approval ka wait hai',
    agreedStatus: 'Agreed',
    statusLabel: 'Proposal status',
    copyProposal: 'Proposal copy karein',
    copiedProposal: 'Proposal copy ho gaya',
    markSent: 'Bheja hua mark karein',
    markedSent: 'Bheja hua mark kiya',
    copyFailed: 'Copy nahi hua. Phir try karein.',
    agree: 'Agreed mark karein',
    confirmAgreement: 'Agreed scope confirm karein?',
    confirmAgreementDescription:
      'Sirf tab confirm karein jab client ne isi scope ko approve kiya ho.',
    cancel: 'Cancel',
    confirm: 'Agreement confirm karein',
    applying: 'Agreement save ho raha hai',
    approved: 'Approved scope',
    approvedDescription:
      'Yeh priority plan approve ho gaya hai. Original client requirements aur evidence nahi badle hain.',
    refresh: 'Naye options banayein',
  },
  readiness: {
    title: 'Project readiness',
    description:
      'Open decisions check karein aur har in-scope work item ke acceptance checks agree karein.',
    check: 'Readiness check karein',
    checking: 'Readiness check ho rahi hai',
    retry: 'Phir try karein',
    blocked: 'Blocked',
    needsReview: 'Criteria approval chahiye',
    ready: 'Start karne ke liye ready',
    blocking: 'Start se pehle resolve karein',
    nonBlocking: 'Baad mein decide kar sakte hain',
    noBlocking: 'Koi blocking decision nahi hai.',
    noNonBlocking: 'Koi aur open decision nahi hai.',
    blockingReason: 'Yeh decision kaam ya delivery plan badal sakta hai.',
    nonBlockingReason: 'Agreed kaam roke bina yeh decision open reh sakta hai.',
    resolve: 'Questions ka answer dein',
    criteria: 'Acceptance criteria',
    criterion: (index: number) => `Acceptance criterion ${index}`,
    noCriteria: 'Abhi koi in-scope acceptance criteria available nahi hain.',
    approve: 'Criteria approve karein',
    confirmApproval: 'Yeh acceptance criteria approve karein?',
    confirmApprovalDescription:
      'Confirm karein ki har work item accept hone ke checks clear hain.',
    cancel: 'Cancel',
    confirm: 'Criteria approve karein',
    approving: 'Approve ho raha hai',
    approved: 'Criteria approve ho gaye',
    approvedWithBlockers:
      'Criteria approve ho gaye hain, lekin open decisions resolve hone tak project blocked rahega.',
    copyChecklist: 'Acceptance checklist copy karein',
    copiedChecklist: 'Checklist copy ho gayi',
    copyFailed: 'Copy nahi hua. Phir try karein.',
  },
  dialog: {
    title: 'Naya project shuru karein?',
    description:
      'Current brief, edits aur saved draft is device se hat jayenge.',
    close: 'Band karein',
    keepEditing: 'Brief rakhein',
    newBrief: 'Naya project shuru karein',
  },
  errors: {
    analysis: {
      'invalid-request': 'Request check karke phir try karein.',
      'invalid-response': 'Result read nahi hua. Aapki request safe hai.',
      network: 'Server nahi mila. Internet check karke phir try karein.',
      'provider-rate-limit':
        'AI service busy hai. Aapki request safe hai. Thodi der baad try karein.',
      'rate-limit': 'Bahut requests aa gayi hain. Thodi der baad try karein.',
      'revision-conflict': 'Request badal gayi hai. Phir try karein.',
      'request-too-long':
        'Request bahut lambi hai. Ise 30,000 characters tak rakhein.',
      server: 'Service busy hai. Aapki request safe hai. Phir try karein.',
      'stale-readiness':
        'Readiness check purana ho gaya hai. Naya check banayein.',
      'stale-scope':
        'Scope options purane ho gaye hain. Naye options banayein.',
      'interview-state': 'Request continue nahi hui. Phir try karein.',
      timeout:
        'AI service ne zyada time liya. Aapki request safe hai. Phir try karein.',
    },
    clarification: {
      'invalid-request': 'Answers check karke phir try karein.',
      'invalid-response': 'Update read nahi hua. Aapka draft safe hai.',
      network: 'Server nahi mila. Aapka draft safe hai.',
      'provider-rate-limit':
        'AI service busy hai. Aapka draft aur answers safe hain. Thodi der baad try karein.',
      'rate-limit': 'Bahut requests aa gayi hain. Thodi der baad try karein.',
      'revision-conflict':
        'Answer save hone se pehle brief badal gaya. Questions band karke phir try karein.',
      'request-too-long':
        'Original request bahut lambi hai. Ise 30,000 characters tak rakhein.',
      server: 'Service busy hai. Aapka draft aur answers safe hain.',
      'stale-readiness':
        'Readiness check purana ho gaya hai. Naya check banayein.',
      'stale-scope':
        'Scope options purane ho gaye hain. Naye options banayein.',
      'interview-state':
        'Ab aur questions nahi khul sakte. Apna current brief check karein.',
      timeout:
        'AI service ne zyada time liya. Aapka draft aur answers safe hain. Phir try karein.',
    },
    negotiation: {
      'invalid-request': 'Yeh scope option ab valid nahi hai.',
      'invalid-response':
        'Scope options read nahi hue. Aapka brief nahi badla.',
      network: 'Server nahi mila. Aapka brief nahi badla.',
      'provider-rate-limit': 'AI service busy hai. Thodi der baad try karein.',
      'rate-limit': 'Bahut requests aa gayi hain. Thodi der baad try karein.',
      'revision-conflict': 'Brief badal gaya hai. Naye scope options banayein.',
      'request-too-long': 'Original request bahut lambi hai.',
      server: 'Scope options abhi available nahi hain. Phir try karein.',
      'stale-readiness':
        'Readiness check purana ho gaya hai. Naya check banayein.',
      'stale-scope': 'Brief badal gaya hai. Naye scope options banayein.',
      'interview-state': 'Current brief update complete karke phir try karein.',
      timeout: 'AI service ne zyada time liya. Phir try karein.',
    },
    readiness: {
      'invalid-request': 'Current brief abhi check nahi ho sakta.',
      'invalid-response':
        'Readiness result read nahi hua. Aapke edits nahi badle hain.',
      network: 'Server nahi mila. Aapke criteria nahi badle hain.',
      'provider-rate-limit': 'AI service busy hai. Thodi der baad try karein.',
      'rate-limit': 'Bahut requests aa gayi hain. Thodi der baad try karein.',
      'revision-conflict': 'Brief badal gaya hai. Readiness phir check karein.',
      'request-too-long': 'Original request bahut lambi hai.',
      server: 'Readiness abhi available nahi hai. Phir try karein.',
      'stale-readiness':
        'Yeh readiness check purana hai. Readiness phir check karein.',
      'stale-scope':
        'Agreed scope badal gaya hai. Readiness phir check karein.',
      'interview-state': 'Current brief update complete karke phir try karein.',
      timeout: 'AI service ne zyada time liya. Phir try karein.',
    },
    unknownAnalysis: 'Request check nahi hui. Phir try karein.',
    unknownClarification: 'Brief update nahi hua. Aapka draft safe hai.',
    unknownNegotiation: 'Scope update nahi hua. Aapka brief nahi badla.',
    unknownReadiness:
      'Readiness update nahi hui. Aapke criteria nahi badle hain.',
  },
  briefFields: {
    groups: ['Project', 'Kaam', 'Delivery'],
    fields: {
      projectName: 'Project ka naam',
      summary: 'Short summary',
      objectives: 'Goals',
      targetAudience: 'Kaun use karega',
      scope: 'Kya include hai',
      exclusions: 'Kya include nahi hai',
      functionality: 'Features',
      design: 'Design',
      content: 'Content',
      responsibilities: 'Kaun kya karega',
      constraints: 'Limits',
      timeline: 'Deadline',
      budget: 'Budget',
      successCriteria: 'Complete kab hoga',
    },
  },
} as const;

export const uiCopy = {
  english,
  hinglish,
} as const satisfies Record<ContentLanguage, object>;

export type UiCopy = (typeof uiCopy)[ContentLanguage];

export const languageName = (
  language: ContentLanguage,
  copy: UiCopy,
): string =>
  language === 'hinglish' ? copy.header.hinglish : copy.header.english;
