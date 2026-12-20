import type { ReviewCategory } from "@workspace/db";

export interface PlaybookCriterion {
  id: string;
  category: ReviewCategory;
  label: string;
  preferredPolicy: string;
  priorityRules: {
    high: string;
    medium: string;
    low: string;
    aligned: string;
  };
  retrievalQuery: string;
}

export interface ReviewPlaybook {
  id: string;
  name: string;
  description: string;
  version: string;
  criteria: PlaybookCriterion[];
}

export const DEFAULT_PLAYBOOK_ID = "fictional-commercial-standard-v1";

/**
 * Configurable educational contract review playbook for fictional contracts.
 * Covers all 7 core commercial review categories with preferred policies and
 * priority escalation rules. Not legal advice.
 */
export const REVIEW_PLAYBOOKS: ReviewPlaybook[] = [
  {
    id: DEFAULT_PLAYBOOK_ID,
    name: "Commercial Contract Baseline (Educational)",
    description:
      "Fictional educational review playbook evaluating payment terms, liability, indemnification, confidentiality, termination, renewal, and intellectual property.",
    version: "1.0",
    criteria: [
      {
        id: "crit-payment-terms",
        category: "payment_terms",
        label: "Payment Terms",
        preferredPolicy:
          "Invoices payable Net 30 calendar days from receipt, undisputed amounts only, late-payment interest capped at 1.5% per month or legal maximum, with clear billing milestones.",
        priorityRules: {
          high: "Payment due in fewer than 15 days, uncapped/excessive late fees (>2%/month), conflicting payment terms across pages, or no right to withhold disputed invoices.",
          medium:
            "Payment window outside Net 30 (e.g. Net 45–60 or Net 15), ambiguous invoicing triggers, or missing fee/payment terms in a commercial services agreement.",
          low: "Minor administrative wording differences with clear Net 30 economics.",
          aligned:
            "Matches Net 30 undisputed payment with reasonable late-fee cap (<=1.5%/month).",
        },
        retrievalQuery:
          "fees invoicing payment terms net days overdue late payment interest rate disputed invoice",
      },
      {
        id: "crit-liability",
        category: "liability",
        label: "Limitation of Liability",
        preferredPolicy:
          "Mutual exclusion of indirect/consequential damages and aggregate liability capped at fees paid or payable in the preceding 12 months, with narrow carve-outs (confidentiality breach, willful misconduct, payment obligations).",
        priorityRules: {
          high: "Uncapped general liability, one-sided liability cap, missing liability cap in a commercial services contract, or conflicting cap numbers across pages.",
          medium:
            "Cap significantly above 12 months of fees, broad or ambiguous carve-outs, or missing consequential damages waiver.",
          low: "Minor wording variation while keeping mutual consequential waiver and ~12-month cap.",
          aligned:
            "Mutual consequential damages exclusion with an aggregate cap around 12 months of fees and narrow standard carve-outs.",
        },
        retrievalQuery:
          "limitation of liability consequential indirect damages aggregate cap twelve months fees exceptions exclusions",
      },
      {
        id: "crit-indemnification",
        category: "indemnification",
        label: "Indemnification",
        preferredPolicy:
          "Mutual indemnification for third-party IP infringement and bodily injury/tangible property damage, with prompt written notice and defense control procedures.",
        priorityRules: {
          high: "One-sided broad indemnification covering ordinary negligence, uncapped indemnity for all breaches, or missing indemnification in a commercial services agreement.",
          medium:
            "Indemnification present but missing defense-control mechanics, notice requirements, or clear IP infringement scope.",
          low: "Mostly mutual indemnification with minor procedural omissions.",
          aligned:
            "Clear mutual indemnification scope with prompt notice and defense control.",
        },
        retrievalQuery:
          "indemnify indemnification defend hold harmless third-party claim intellectual property infringement",
      },
      {
        id: "crit-confidentiality",
        category: "confidentiality",
        label: "Confidentiality",
        preferredPolicy:
          "Mutual confidentiality obligations with standard exclusions (public domain, prior knowledge, independent development, compelled disclosure), 3-to-5 year survival, and ongoing trade secret protection.",
        priorityRules: {
          high: "One-sided confidentiality, perpetual confidentiality on non-trade-secret info without exclusions, or missing confidentiality clause.",
          medium:
            "Survival period under 2 years or over 7 years, ambiguous definition of Confidential Information, or missing return/destruction clause.",
          low: "Minor notice or marking formalities while core mutual protections and exclusions are intact.",
          aligned:
            "Mutual confidentiality with standard exclusions, 3–5 year survival, and trade secret protection.",
        },
        retrievalQuery:
          "confidential information nondisclosure obligations exceptions trade secrets survival period return destroy",
      },
      {
        id: "crit-termination",
        category: "termination",
        label: "Termination",
        preferredPolicy:
          "Termination for material breach with at least 30 calendar days written cure period, plus defined termination-for-convenience notice (30–60 days) and clear payment for work performed.",
        priorityRules: {
          high: "Immediate termination without cure period for curable breach, no exit right for material breach, or conflicting notice periods across pages.",
          medium:
            "Short cure period (<15 days), one-sided termination for convenience, or ambiguous post-termination payment/wind-down obligations.",
          low: "Minor notice-delivery wording differences with clear breach cure and convenience terms.",
          aligned:
            "Material breach termination with ~30-day cure period and balanced termination-for-convenience notice.",
        },
        retrievalQuery:
          "termination for cause material breach cure period termination for convenience written notice days",
      },
      {
        id: "crit-renewal",
        category: "renewal",
        label: "Term & Renewal",
        preferredPolicy:
          "Defined initial term (1–3 years); no automatic renewal without at least 30–60 calendar days advance written opt-out notice.",
        priorityRules: {
          high: "Silent auto-renewal with short/hidden opt-out window (<15 days) or perpetual lock-in without termination right.",
          medium:
            "Auto-renewal with 90+ day lock-in window, ambiguous renewal duration, or conflicting term dates across pages.",
          low: "Fixed term with explicit written extension requirement or standard 30–60 day opt-out.",
          aligned:
            "Clear initial term with either mutual written renewal or transparent 30–60 day opt-out notice.",
        },
        retrievalQuery:
          "initial term effective date expiration automatic renewal successive periods opt-out non-renewal notice",
      },
      {
        id: "crit-intellectual-property",
        category: "intellectual_property",
        label: "Intellectual Property",
        preferredPolicy:
          "Each party retains pre-existing background IP; customer receives clear ownership or license to paid deliverables without transferring vendor's reusable platform/background tools.",
        priorityRules: {
          high: "Unintended assignment of background IP, no license granted to use deliverables, or conflicting ownership clauses across pages.",
          medium:
            "Ambiguous boundary between background IP and project deliverables, or missing IP clause in a services/development agreement.",
          low: "Minor license wording nuances while background vs. deliverable IP boundaries are clear.",
          aligned:
            "Clear retention of background IP and explicit deliverable ownership or license upon payment.",
        },
        retrievalQuery:
          "intellectual property ownership deliverables background pre-existing IP license assignment work product",
      },
    ],
  },
];

export function getReviewPlaybookById(playbookId?: string): ReviewPlaybook {
  if (!playbookId) return REVIEW_PLAYBOOKS[0]!;
  return (
    REVIEW_PLAYBOOKS.find((p) => p.id === playbookId) ?? REVIEW_PLAYBOOKS[0]!
  );
}
