// The picker, working profile and Studio direction reader share these levels.
export const preferenceModes = [
  { id: "aware", title: "Be aware", application: "background", text: "These details are background information. They imply no action or restriction." },
  { id: "best", title: "When best", application: "conditional", text: "Follow a preference when it is the best fit for the task." },
  { id: "necessary", title: "When necessary", application: "conditional", text: "Apply a preference only when the task requires it." },
  { id: "possible", title: "Whenever possible", application: "active", text: "Follow applicable preferences whenever feasible." },
  { id: "only", title: "Only", application: "active", text: "For choices covered here, use only the listed options. If none fits, explain the conflict." },
  {
    id: "always", title: "ALWAYS", application: "active",
    hint: "Apply every time. Explain any necessary fallback.",
    text: "Apply every relevant preference every time. If one is impossible to follow, explain why and use the closest permitted alternative."
  },
  {
    id: "always-strict", title: "Always no matter what", application: "active",
    hint: "Ask before skipping or substituting.",
    text: "Treat every relevant preference as required. If blocked, pause the affected step and ask before skipping the preference or using a substitute. Continue independent work."
  },
]

export const preferenceMode = (mix) => preferenceModes.find(mode => mode.id === mix?.preferenceIntensity) ?? preferenceModes[0]
