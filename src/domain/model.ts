// ---------- Oferta ----------
export type Priority = 'must' | 'nice';

/** Requisito tal como lo devuelve el extractor (LLM). */
export interface RawRequirement {
  term: string; // forma exacta en la oferta: "React-Native"
  priority: Priority;
}

export interface JobPosting {
  url: string;
  title: string;
  company: string;
  seniority?: string;
  language: 'en' | 'es' | 'other';
  remote?: boolean;
  requirements: RawRequirement[];
  rawText: string;
}

// ---------- Perfil maestro ----------
export interface ProfileBullet {
  id: string; // sourceId estable: "initech-1"
  text: string;
}

export interface ProfileExperience {
  id: string;
  company: string;
  role: string;
  start: string; // MM/YYYY
  end?: string; // MM/YYYY | undefined = actual
  bullets: ProfileBullet[];
}

export interface MasterProfile {
  name: string;
  headline: string;
  contact: { email: string; phone?: string; location?: string; linkedin?: string; github?: string };
  summary: string;
  experiences: ProfileExperience[];
  /** Skills declaradas que no aparecen en ningún bullet (canónicos o texto libre). */
  extraSkills: string[];
  languages: Array<{ name: string; level: string }>;
  education: Array<{ title: string; institution: string; year?: string }>;
}

// ---------- Matching ----------
export interface RequirementMatch {
  canonical: string; // "reactNative", "react+redux", "language:english:b2", or a slug if unknown
  known: boolean; // every part of the term is in the catalogue (tech/aliases.ts)
  postingForm: string; // "React-Native"
  priority: Priority;
  sourceIds: string[]; // bullets that back it, "extra-skill" or "language:English"; empty if any part is missing
  inProfile: boolean;
}

// ---------- CV adaptado ----------
export interface TailoredBullet {
  text: string;
  sourceId: string;
}

export interface TailoredExperience {
  experienceId: string;
  bullets: TailoredBullet[];
}

export interface TailoredCV {
  postingUrl: string;
  language: JobPosting['language'];
  headline: string;
  summary: string;
  skills: string[]; // ya formateadas: "React Native (RN)"
  experiences: TailoredExperience[];
}
