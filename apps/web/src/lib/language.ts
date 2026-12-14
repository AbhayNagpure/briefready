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
    progressLabel: 'Project progress',
    stages: {
      review: 'Review brief',
      questions: 'Answer questions',
      scope: 'Agree on work',
      readiness: 'Ready to start',
    },
    stageStatus: {
      completed: 'completed',
      current: 'current',
      pending: 'pending',
    },
    steps: {
      questions: {
        action: 'Answer Questions',
        freelancer:
          'Check the open details with your client. You can skip anything they have not decided.',
        client:
          'Answer a few questions about what you need. You can skip anything you have not decided.',
      },
      reviewAnswers: {
        action: 'Review answers',
        freelancer:
          'Review the updated brief with your client. Accepting it does not close unanswered decisions.',
        client:
          'Check that the updated brief matches what you want. Unanswered decisions will stay open.',
      },
      scope: {
        action: 'Decide What to Include',
        freelancer:
          'Choose what to build now and what can wait, then agree it with your client.',
        client:
          'Choose what you need now and what can wait. Only agree to a plan you are happy with.',
      },
      agreement: {
        action: 'Review shared plan',
        freelancer:
          'The proposal is marked as sent. Wait for your client’s approval before marking it agreed.',
        client:
          'Review the shared plan with your freelancer. Mark it agreed only when you both approve.',
      },
      readiness: {
        action: 'Ready to Start?',
        freelancer:
          'Check what still needs a decision and agree how your client will check the finished work.',
        client:
          'Check what still needs a decision and how you will know the work is complete.',
      },
      blockers: {
        action: 'Review open decisions',
        freelancer:
          'Some decisions still need your client’s input before work can start. Review them first.',
        client:
          'Some decisions still need your input before work can start. Review them first.',
      },
      checklist: {
        action: 'Review Completion Checklist',
        freelancer:
          'Review the completion checks with your client before approving them.',
        client:
          'Review the completion checks. Edit anything that does not match what you expect.',
      },
      share: {
        action: 'Copy project brief',
        freelancer:
          'The checks are approved. Share the brief with your client and confirm the plan together.',
        client:
          'The checks are approved. Share the brief with your freelancer and confirm the plan together.',
      },
      brief: {
        action: 'Review brief',
        freelancer:
          'No work is confirmed yet. Review the request with your client before agreeing a plan.',
        client:
          'No work is confirmed yet. Review your request before agreeing a plan.',
      },
    },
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
    deliverables: 'Work to Complete',
    questions: 'Questions',
    scopePlan: 'Decide What to Include',
    readiness: 'Ready to Start?',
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
    manualEditNotice: (hasOpenQuestions: boolean) =>
      hasOpenQuestions
        ? 'Manual edits update the copied brief only. Answer open questions to update requirements, scope, and readiness.'
        : 'Manual edits update the copied brief only. Verified requirements, scope, and readiness stay unchanged.',
  },
  clarification: {
    review: 'Review your brief',
    reviewDescription:
      'Your latest changes are saved. Review the updated brief. Any unanswered decisions stay open.',
    reviewUpdatedBrief: 'Review updated brief',
    preparing: 'Preparing your next question',
    retry: 'Try again',
    resume: 'Answer more',
    accept: 'Accept brief',
    complete: 'Brief accepted',
    blockerQuestionNumber: (current: number, total: number) =>
      `Blocking decision ${current} of ${total}`,
    blockersResolvedTitle: 'Brief updated',
    blockersResolvedDescription:
      'Your answer has been saved and blocking decisions have been updated.',
    blockersResolvedScopeInvalidated:
      'Your answer has been saved. Since scope constraints changed, review Agree on work before checking readiness.',
    goToScope: 'Review Agree on work',
    backToReadiness: 'Back to Ready to Start?',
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
    title: 'Decide What to Include',
    description:
      'Compare what to do now and what can wait. Your original request stays unchanged.',
    create: 'Create options',
    creating: 'Creating options',
    tryAgain: 'Try again',
    findings: 'Things to check',
    potentialConflict: 'Potential conflict',
    missingInformation: 'Missing information',
    noFindings: 'No clear conflict was found in the shared details.',
    noConfirmedWork:
      'Confirm at least one piece of work before comparing options.',
    missingBudget: 'Budget is still open.',
    missingDeadline: 'Deadline is still open.',
    alternatives: 'Work options',
    option: (index: number) => `Option ${index}`,
    chooseOption: 'Customise this option',
    selectedOption: 'Selected option',
    essential: 'Must Have',
    optional: 'Nice to Have',
    deferred: 'Later',
    noItems: 'No items',
    tradeoffs: 'Trade-offs',
    benefit: 'Benefit',
    compromise: 'Compromise',
    originalScope: 'Originally requested work',
    customise: 'Choose what to include',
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
    confirmAgreement: 'Agree to this work plan?',
    confirmAgreementDescription:
      'Only confirm once both client and freelancer agree to this exact plan.',
    cancel: 'Cancel',
    confirm: 'Confirm agreement',
    applying: 'Saving agreement',
    approved: 'Agreed work',
    approvedDescription:
      'This work plan is agreed. The original request and its supporting details are unchanged.',
    refresh: 'Create new options',
  },
  readiness: {
    title: 'Ready to Start?',
    description:
      'Check what still needs a decision and how you will know the agreed work is complete.',
    check: 'Check before starting',
    checking: 'Checking the plan',
    retry: 'Try again',
    blocked: 'Decisions needed before starting',
    needsReview: 'Completion checklist needs approval',
    ready: 'Ready to start',
    blocking: 'Resolve before starting',
    nonBlocking: 'Can be decided later',
    noBlocking: 'No decisions are holding up the work.',
    noNonBlocking: 'No other open decisions.',
    blockingReason: 'This decision can change the work or delivery plan.',
    nonBlockingReason: 'This can stay open without stopping the agreed work.',
    resolve: 'Answer questions',
    criteria: 'Completion Checklist',
    criterion: (index: number) => `Completion check ${index}`,
    noCriteria: 'No completion checks are available for the agreed work yet.',
    approve: 'Approve checklist',
    confirmApproval: 'Approve this completion checklist?',
    confirmApprovalDescription:
      'Confirm that these checks clearly describe when each piece of work is done.',
    cancel: 'Cancel',
    confirm: 'Approve checklist',
    approving: 'Approving',
    approved: 'Checklist approved',
    approvedWithBlockers:
      'The checklist is approved, but the open decisions still need answers before work can start.',
    copyChecklist: 'Copy completion checklist',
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
      'interview-answer':
        'The current answer could not be applied. Please try again.',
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
        'This interview cannot continue from here. Review your current brief.',
      'interview-answer':
        'We could not safely apply that answer. Add a little more detail and try again. Your brief is unchanged.',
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
      'interview-answer': 'The current answer could not be applied. Try again.',
      timeout: 'The AI service took too long. Try again.',
    },
    readiness: {
      'invalid-request': 'The current brief cannot be checked yet.',
      'invalid-response':
        'The readiness result could not be read. Your edits are unchanged.',
      network: 'Could not reach the server. Your checklist is unchanged.',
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
      'interview-answer': 'The current answer could not be applied. Try again.',
      timeout: 'The AI service took too long. Try again.',
    },
    unknownAnalysis: 'Could not check this request. Please try again.',
    unknownClarification: 'Could not update the brief. Your draft is safe.',
    unknownNegotiation: 'Could not update the scope. Your brief is unchanged.',
    unknownReadiness: 'Could not check the plan. Your checklist is unchanged.',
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
    progressLabel: 'Project progress',
    stages: {
      review: 'Brief check karein',
      questions: 'Questions ka answer dein',
      scope: 'Kaam tay karein',
      readiness: 'Start karne ke liye ready',
    },
    stageStatus: {
      completed: 'complete',
      current: 'current',
      pending: 'baaki',
    },
    steps: {
      questions: {
        action: 'Questions ka answer dein',
        freelancer:
          'Client se baaki details poochhein. Jo abhi decide nahi hua, use skip kar sakte hain.',
        client:
          'Apne project ke kuch questions ka answer dein. Jo abhi decide nahi hua, use skip kar sakte hain.',
      },
      reviewAnswers: {
        action: 'Answers check karein',
        freelancer:
          'Client ke saath updated brief check karein. Accept karne se baaki decisions band nahi honge.',
        client:
          'Check karein ki updated brief aapki zaroorat se match karta hai. Baaki decisions open rahenge.',
      },
      scope: {
        action: 'Kya shamil karein?',
        freelancer:
          'Kya abhi banana hai aur kya baad mein, client ke saath tay karein.',
        client:
          'Kya abhi chahiye aur kya baad mein, choose karein. Plan theek lage tabhi agree karein.',
      },
      agreement: {
        action: 'Bheja hua plan dekhein',
        freelancer:
          'Proposal bheja hua mark hai. Agreed mark karne se pehle client ke approval ka wait karein.',
        client:
          'Freelancer ke saath bheja hua plan dekhein. Dono approve karein tabhi agreed mark karein.',
      },
      readiness: {
        action: 'Shuru karne ke liye ready?',
        freelancer:
          'Baaki decisions check karein aur client ke saath tay karein ki poora kaam kaise check hoga.',
        client:
          'Dekhein kya decide karna baaki hai aur kaise pata chalega ki kaam poora hai.',
      },
      blockers: {
        action: 'Baaki decisions dekhein',
        freelancer:
          'Kaam shuru karne se pehle kuch decisions par client ka answer chahiye. Pehle unhe dekhein.',
        client:
          'Kaam shuru karne se pehle kuch decisions par aapka answer chahiye. Pehle unhe dekhein.',
      },
      checklist: {
        action: 'Completion checklist dekhein',
        freelancer:
          'Approve karne se pehle client ke saath kaam poora hone ke checks dekhein.',
        client:
          'Kaam poora hone ke checks dekhein. Jo aapki zaroorat se match nahi karta, use edit karein.',
      },
      share: {
        action: 'Project brief copy karein',
        freelancer:
          'Checks approve ho gaye hain. Client ko brief bhejein aur saath mein plan confirm karein.',
        client:
          'Checks approve ho gaye hain. Freelancer ko brief bhejein aur saath mein plan confirm karein.',
      },
      brief: {
        action: 'Brief check karein',
        freelancer:
          'Abhi koi kaam confirm nahi hai. Plan tay karne se pehle client ke saath request check karein.',
        client:
          'Abhi koi kaam confirm nahi hai. Plan tay karne se pehle apni request check karein.',
      },
    },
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
    deliverables: 'Poora karne wala kaam',
    questions: 'Questions',
    scopePlan: 'Kya shamil karein?',
    readiness: 'Shuru karne ke liye ready?',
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
    manualEditNotice: (hasOpenQuestions: boolean) =>
      hasOpenQuestions
        ? 'Manual edits sirf copy kiye gaye brief ko update karte hain. Requirements, scope aur readiness update karne ke liye open questions ka answer dein.'
        : 'Manual edits sirf copy kiye gaye brief ko update karte hain. Confirmed requirements, scope aur readiness nahi badalte.',
  },
  clarification: {
    review: 'Apna brief check karein',
    reviewDescription:
      'Aapke latest changes save ho gaye hain. Updated brief check karein. Jo decisions baaki hain, woh open rahenge.',
    reviewUpdatedBrief: 'Updated brief check karein',
    preparing: 'Agla question taiyar ho raha hai',
    retry: 'Phir try karein',
    resume: 'Aur answers dein',
    accept: 'Brief accept karein',
    complete: 'Brief accept ho gaya',
    blockerQuestionNumber: (current: number, total: number) =>
      `Zaroori decision ${current} of ${total}`,
    blockersResolvedTitle: 'Brief update ho gaya',
    blockersResolvedDescription:
      'Aapka answer save ho gaya hai aur zaroori decisions update ho gaye hain.',
    blockersResolvedScopeInvalidated:
      'Aapka answer save ho gaya hai. Scope constraints badalne ki wajah se Ready to Start? se pehle Kaam tay karein check karein.',
    goToScope: 'Kaam tay karein dekhein',
    backToReadiness: 'Ready to Start? par wapas jayein',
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
    title: 'Kya shamil karein?',
    description:
      'Kya abhi karna hai aur kya baad mein, uske options dekhein. Original request nahi badlegi.',
    create: 'Options banayein',
    creating: 'Options ban rahe hain',
    tryAgain: 'Phir try karein',
    findings: 'Yeh check karein',
    potentialConflict: 'Possible conflict',
    missingInformation: 'Missing information',
    noFindings: 'Shared details mein koi clear conflict nahi mila.',
    noConfirmedWork:
      'Options dekhne se pehle kam se kam ek kaam confirm karein.',
    missingBudget: 'Budget abhi open hai.',
    missingDeadline: 'Deadline abhi open hai.',
    alternatives: 'Kaam ke options',
    option: (index: number) => `Option ${index}`,
    chooseOption: 'Is option ko customise karein',
    selectedOption: 'Selected option',
    essential: 'Zaroor chahiye',
    optional: 'Ho toh achha hai',
    deferred: 'Baad mein',
    noItems: 'Koi item nahi',
    tradeoffs: 'Faayde aur compromises',
    benefit: 'Faayda',
    compromise: 'Compromise',
    originalScope: 'Pehle maanga gaya kaam',
    customise: 'Kaam choose karein',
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
    confirmAgreement: 'Is kaam ke plan par agree karein?',
    confirmAgreementDescription:
      'Sirf tab confirm karein jab client aur freelancer dono isi plan par agree hon.',
    cancel: 'Cancel',
    confirm: 'Agreement confirm karein',
    applying: 'Agreement save ho raha hai',
    approved: 'Tay hua kaam',
    approvedDescription:
      'Yeh kaam ka plan tay ho gaya hai. Original request aur uski details nahi badli hain.',
    refresh: 'Naye options banayein',
  },
  readiness: {
    title: 'Shuru karne ke liye ready?',
    description:
      'Dekhein kya decide karna baaki hai aur kaise pata chalega ki tay hua kaam poora hai.',
    check: 'Shuru karne se pehle check karein',
    checking: 'Plan check ho raha hai',
    retry: 'Phir try karein',
    blocked: 'Shuru karne se pehle decisions chahiye',
    needsReview: 'Kaam poora hone ki checklist approve karein',
    ready: 'Start karne ke liye ready',
    blocking: 'Start se pehle resolve karein',
    nonBlocking: 'Baad mein decide kar sakte hain',
    noBlocking: 'Koi decision kaam ko rok nahi raha.',
    noNonBlocking: 'Koi aur open decision nahi hai.',
    blockingReason: 'Yeh decision kaam ya delivery plan badal sakta hai.',
    nonBlockingReason: 'Agreed kaam roke bina yeh decision open reh sakta hai.',
    resolve: 'Questions ka answer dein',
    criteria: 'Kaam poora hone ki checklist',
    criterion: (index: number) => `Kaam poora hone ka check ${index}`,
    noCriteria: 'Tay hue kaam ke checks abhi available nahi hain.',
    approve: 'Checklist approve karein',
    confirmApproval: 'Yeh checklist approve karein?',
    confirmApprovalDescription:
      'Confirm karein ki in checks se saaf pata chalega ki har kaam poora hai.',
    cancel: 'Cancel',
    confirm: 'Checklist approve karein',
    approving: 'Approve ho raha hai',
    approved: 'Checklist approve ho gayi',
    approvedWithBlockers:
      'Checklist approve ho gayi hai, lekin kaam shuru karne se pehle baaki decisions ke answers chahiye.',
    copyChecklist: 'Checklist copy karein',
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
      'interview-answer': 'Current answer apply nahi hua. Phir try karein.',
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
        'Yeh interview yahan continue nahi ho sakta. Apna current brief check karein.',
      'interview-answer':
        'Yeh answer safely apply nahi hua. Thoda aur detail likhkar phir try karein. Aapka brief nahi badla.',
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
      'interview-answer': 'Current answer apply nahi hua. Phir try karein.',
      timeout: 'AI service ne zyada time liya. Phir try karein.',
    },
    readiness: {
      'invalid-request': 'Current brief abhi check nahi ho sakta.',
      'invalid-response':
        'Readiness result read nahi hua. Aapke edits nahi badle hain.',
      network: 'Server nahi mila. Aapki checklist nahi badli hai.',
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
      'interview-answer': 'Current answer apply nahi hua. Phir try karein.',
      timeout: 'AI service ne zyada time liya. Phir try karein.',
    },
    unknownAnalysis: 'Request check nahi hui. Phir try karein.',
    unknownClarification: 'Brief update nahi hua. Aapka draft safe hai.',
    unknownNegotiation: 'Scope update nahi hua. Aapka brief nahi badla.',
    unknownReadiness: 'Plan check nahi hua. Aapki checklist nahi badli hai.',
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
