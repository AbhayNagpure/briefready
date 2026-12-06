export type RequesterRole = 'freelancer' | 'client';

type RequesterRoleContent = {
  buttonLabel: string;
  exampleRequest: string;
  heading: string;
  helperText: string;
  inputLabel: string;
  loadingLabel: string;
  placeholder: string;
  subtitle: string;
};

export const requesterRoleContent = {
  freelancer: {
    heading: 'Clarity before you build.',
    subtitle: "Turn your client's words into a clear project plan.",
    inputLabel: 'Client request',
    placeholder: "Paste your client's request here...",
    helperText: 'Paste the request exactly as your client sent it.',
    buttonLabel: 'Analyze request',
    loadingLabel: 'Analyzing request',
    exampleRequest:
      'I need a modern portfolio website to showcase my video editing work. My budget is ₹15,000.',
  },
  client: {
    heading: "Let's plan your project.",
    subtitle:
      "Tell us what you want to build. We'll help you work out the details.",
    inputLabel: 'Project request',
    placeholder: 'Describe what you want to build in your own words...',
    helperText:
      'Share what you know. You can leave uncertain details open for now.',
    buttonLabel: 'Create my brief',
    loadingLabel: 'Creating brief',
    exampleRequest:
      'I want a website for my home bakery where customers can view cakes and ask about custom orders. My budget is ₹30,000 and I need it in six weeks.',
  },
} as const satisfies Record<RequesterRole, RequesterRoleContent>;
