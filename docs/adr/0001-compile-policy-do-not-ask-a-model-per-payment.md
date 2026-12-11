# 1. Compile the policy once; never ask a model per payment

**Status:** accepted

**Context.** A card authorisation must be answered inside the issuing processor's window (configured at 1.5 s here); on timeout
the processor stands in. A model call per payment is slow, costs per payment, and gives different answers to the same question.

**Decision.** A model drafts typed rules from the written policy once per policy version. Rules are data, checked by code and
evaluated in memory on the authorisation path.

**Consequences.** Decisions are fast, identical for identical payments and explainable by clause. The study measures the
alternative: the LLM-per-payment design missed the window on about one payment in six and wrongly declined about 6%.
