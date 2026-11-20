"""Heuristic resume parsing engine (real implementation, Phase 3).

Deterministic, regex-based NLP that runs entirely offline — this is the
"clearly-marked development fallback" engine required by the project spec:
no API key is needed, and every result carries its provenance in the
``engine`` field so the UI can label output honestly.

Pipeline:
1. Normalize text and detect canonical section headers.
2. Extract contact details (email, phone, links, location, name).
3. Parse experience entries with date-range reasoning and estimate total
   years of experience (interval merge, falling back to "X years" claims).
4. Parse education entries (degree, field, institution, years, grade).
5. Collect projects and certifications.
6. Build a concise summary from the summary/profile section when present.

When an OpenAI API key is configured the service exposes an LLM-enrichment
seam (``_llm_enrich``) that may refine the heuristic output; until that
lands, the heuristic result is always returned as-is and labelled.
"""

from __future__ import annotations

import re
from datetime import datetime

ENGINE_ID = "heuristic-regex-v1"

# ---------------------------------------------------------------------------
# Section header detection
# ---------------------------------------------------------------------------

SECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("summary", re.compile(r"^(professional\s+)?(summary|profile|objective|about\s*me?)\b[:\- ]*$", re.I)),
    ("experience", re.compile(r"^((work|professional|employment)\s+)?(experience|work\s+history|employment\s+history|career\s+history)\b[:\- ]*$", re.I)),
    ("education", re.compile(r"^(education|academic\s+(background|qualifications)|qualifications)\b[:\- ]*$", re.I)),
    ("skills", re.compile(r"^((technical|core|key)\s+)?(skills|skills\s*(&|and)\s*(tools|expertise)|technologies|tech\s+stack|competencies)\b[:\- ]*$", re.I)),
    ("projects", re.compile(r"^((personal|key|selected)\s+)?(projects|project\s+work)\b[:\- ]*$", re.I)),
    ("certifications", re.compile(r"^(certifications?|licenses?|licences?|courses\s*(&|and)\s*certifications?|achievements|awards)\b[:\- ]*$", re.I)),
]

# ---------------------------------------------------------------------------
# Contact extraction
# ---------------------------------------------------------------------------

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_PATTERNS = [
    re.compile(r"\+\d{1,3}[\s.\-]?(?:\(?\d{2,5}\)?[\s.\-]?){1,4}\d{2,5}"),   # +91 98765 43210
    re.compile(r"\(\d{3}\)\s*\d{3}[-.\s]\d{4}"),                            # (415) 555-0132
    re.compile(r"\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b"),                        # 415-555-0132
    re.compile(r"\b[6-9]\d{9}\b"),                                          # 9876543210
    re.compile(r"\b\d{10,12}\b"),                                           # bare long number
]
LINKEDIN_RE = re.compile(r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_%\-]+/?", re.I)
GITHUB_RE = re.compile(r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_%\-]+/?", re.I)
GENERIC_URL_RE = re.compile(r"(?:https?://)[^\s)>\]\"']+", re.I)
PATH_URL_RE = re.compile(r"(?:https?://)?(?:www\.)?[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/[A-Za-z0-9_\-./]+", re.I)
LOCATION_LABEL_RE = re.compile(r"location\s*[:\-]\s*([A-Za-z0-9 ,.\-]{3,60})", re.I)
LOCATION_INLINE_RE = re.compile(
    r"\b([A-Z][A-Za-z .]{2,28},\s*(?:[A-Z]{2}\b|India|USA|U\.S\.A|UK|U\.K|Canada|Germany|"
    r"Singapore|Australia|Netherlands|France|Spain|Italy|UAE|Dubai|Remote))\b"
)
MONTHS = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}
MONTH_WORD = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?"
DATE_RANGE_RE = re.compile(
    rf"({MONTH_WORD}\s*'?\d{{2,4}})\s*(?:-|–|—|to|until|through)\s*"
    rf"({MONTH_WORD}\s*'?\d{{2,4}}|present|current|till\s*date|now|today)",
    re.I,
)
YEARS_CLAIM_RE = re.compile(r"(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years?|yrs?)\b(?:\s*of)?(?:\s*\w+){0,3}?\s*experience", re.I)
GRADE_RE = re.compile(r"(cgpa|gpa|percentage)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?)\s*(%|percent|cgpa|gpa)?", re.I)
BULLET_PREFIX_RE = re.compile(r"^(?:[•\-–—*▪·>]|o\s|\d+\.)\s*")

DEGREE_RE = re.compile(
    r"(b\.?\s?tech|b\.?\s?e\.?\b|bachelor(?:'s)?\b|b\.?\s?sc\b|b\.?\s?s\.?\b|b\.?\s?com\b|b\.?\s?b\.?\s?a\b|"
    r"b\.?\s?a\.?\b|b\.?\s?c\.?\s?a\b|m\.?\s?tech\b|m\.?\s?e\.?\b|master(?:'s)?\b|m\.?\s?sc\b|m\.?\s?s\.?\b|"
    r"m\.?\s?com\b|m\.?\s?b\.?\s?a\b|m\.?\s?c\.?\s?a\b|ph\.?\s?d\b|doctorate\b|diploma\b|"
    r"high\s+school\b|secondary\s+school\b|senior\s+secondary\b|class\s*(?:x{1,3}|10th|12th)\b)",
    re.I,
)
INSTITUTION_RE = re.compile(
    r"\b(college|university|institute|school|academy|polytechnic|iit|nit|bits|iiit|iim)\b", re.I
)
CERT_PROVIDER_RE = re.compile(
    r"\b(aws|azure|google cloud|gcp|coursera|udemy|nptel|oracle|cisco|microsoft|"
    r"scrum alliance|pmp|csm|linkedin learning|edx|kaggle|ibm|meta)\b", re.I
)
CERT_KEYWORD_RE = re.compile(r"\b(certified|certification|certificate)\b", re.I)


def _normalize(text: str) -> str:
    """Normalize line endings and collapse >1 blank lines, strip zero-widths."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u00a0", " ").replace("\u200b", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _detect_sections(lines: list[str]) -> dict[str, int]:
    """Return {canonical_section: line_index_of_header}."""
    found: dict[str, int] = {}
    for idx, raw in enumerate(lines):
        line = raw.strip().rstrip(":").strip()
        if not line or len(line) > 48:
            continue
        for name, pattern in SECTION_PATTERNS:
            if name in found:
                continue
            if pattern.match(line):
                found[name] = idx
                break
    return found


def _slice_section(lines: list[str], sections: dict[str, int], name: str) -> list[str]:
    """Return the lines belonging to a section (up to the next known header)."""
    start = sections.get(name)
    if start is None:
        return []
    bounds = sorted(i for i in sections.values() if i > start)
    end = bounds[0] if bounds else len(lines)
    return lines[start + 1 : end]


def _extract_phone(text: str) -> str | None:
    cleaned = EMAIL_RE.sub(" ", text)  # avoid reading digits from emails
    for pattern in PHONE_PATTERNS:
        m = pattern.search(cleaned)
        if m:
            candidate = m.group(0).strip()
            # Reject obvious year ranges (e.g. "2016 - 2020").
            if re.fullmatch(r"(?:19|20)\d{2}[\s.\-]*(?:19|20)\d{2}", candidate.replace(" ", "")):
                continue
            if sum(ch.isdigit() for ch in candidate) >= 10:
                return candidate
    return None


def _extract_contact(text: str, lines: list[str]) -> dict | None:
    email_m = EMAIL_RE.search(text)
    phone = _extract_phone(text)
    if not email_m and not phone and not LINKEDIN_RE.search(text):
        return None
    linkedin_m = LINKEDIN_RE.search(text)
    github_m = GITHUB_RE.search(text)
    portfolio = None
    for url_m in GENERIC_URL_RE.finditer(text):
        url = url_m.group(0)
        if any(k in url.lower() for k in ("linkedin.com", "github.com")):
            continue
        portfolio = url.rstrip(".,;")
        break
    loc_m = LOCATION_LABEL_RE.search(text) or LOCATION_INLINE_RE.search(text[:800])
    name = _extract_name(lines, email_m.group(0) if email_m else None)
    contact = {
        "name": name,
        "email": email_m.group(0) if email_m else None,
        "phone": phone,
        "location": loc_m.group(1).strip(" ,.-") if loc_m else None,
        "linkedin": linkedin_m.group(0).rstrip("/") if linkedin_m else None,
        "github": github_m.group(0).rstrip("/") if github_m else None,
        "portfolio": portfolio,
    }
    return contact if any(v for v in contact.values()) else None


def _extract_name(lines: list[str], email: str | None) -> str | None:
    for raw in lines[:8]:
        line = raw.strip().strip("|•-–—*")
        if not line or len(line) > 48 or len(line) < 4:
            continue
        lowered = line.lower()
        if "@" in line or "http" in lowered or "resume" in lowered or "curriculum" in lowered:
            continue
        words = line.split()
        if not 1 < len(words) <= 5:
            continue
        alpha_ratio = sum(ch.isalpha() or ch in " .'’" for ch in line) / len(line)
        if alpha_ratio < 0.85:
            continue
        if not all(w[:1].isalpha() for w in words):
            continue
        return " ".join(w.capitalize() if w.isupper() or w.islower() else w for w in words)
    return None


# ---------------------------------------------------------------------------
# Dates & experience
# ---------------------------------------------------------------------------

def _parse_month_year(token: str) -> tuple[int, int] | None:
    token = token.strip().lower().replace("'", "")
    m = re.match(rf"{MONTH_WORD}\s*(\d{{2,4}})", token, re.I)
    if not m:
        return None
    month = MONTHS.get(m.group(1)[:3])
    year = int(m.group(2))
    if year < 100:
        year = 2000 + year if year <= 79 else 1900 + year
    if month and 1970 <= year <= datetime.now().year + 1:
        return year, month
    return None


def _parse_date_range(raw: str) -> tuple[tuple[int, int] | None, tuple[int, int] | None, bool]:
    """Parse a date-range token -> (start, end, is_current)."""
    raw = raw.strip()
    m = DATE_RANGE_RE.search(raw)
    if m:
        start = _parse_month_year(m.group(1))
        end_token = m.group(3)
        if re.match(r"present|current|till\s*date|now|today", end_token, re.I):
            return start, None, True
        return start, _parse_month_year(end_token), False
    # Bare year range: 2019 - 2022
    m = re.search(r"((?:19|20)\d{2})\s*(?:-|–|—|to)\s*((?:19|20)\d{2}|present|current|now)", raw, re.I)
    if m:
        start = (int(m.group(1)), 1)
        if re.match(r"present|current|now", m.group(2), re.I):
            return start, None, True
        return start, (int(m.group(2)), 12), False
    return None, None, False


def _months_between(start: tuple[int, int], end: tuple[int, int]) -> int:
    return max(0, (end[0] - start[0]) * 12 + (end[1] - start[1]))


def _estimate_total_experience(text: str, entries: list[dict]) -> float | None:
    """Interval-merge experience ranges; a self-reported "X years" claim wins
    when it disagrees with the naive interval math by more than a year
    (overlaps/double-counting make intervals unreliable)."""
    intervals: list[tuple[int, int]] = []
    for entry in entries:
        start = entry.get("_start")
        end = entry.get("_end")
        if start:
            end = end or ((datetime.now().year, datetime.now().month) if entry.get("current") else None)
            if end:
                intervals.append(
                    (start[0] * 12 + start[1], end[0] * 12 + end[1])
                )
    total = None
    if intervals:
        intervals.sort()
        merged: list[list[int]] = [list(intervals[0])]
        for s, e in intervals[1:]:
            if s <= merged[-1][1]:
                merged[-1][1] = max(merged[-1][1], e)
            else:
                merged.append([s, e])
        months = sum(e - s for s, e in merged)
        total = round(months / 12, 1) if months > 0 else None
    claim = YEARS_CLAIM_RE.search(text)
    if claim:
        claimed = float(claim.group(1))
        if total is None:
            return claimed
        if abs(total - claimed) > 1.0:
            return claimed  # self-reported total beats noisy interval math
        return total
    return total


def _split_title_company(remainder: str) -> tuple[str | None, str | None]:
    remainder = remainder.strip(" |,-–—")
    if not remainder:
        return None, None
    parts = [p.strip() for p in re.split(r"\s*[|•·]\s*|\s+@\s+|\s+at\s+|\s+,\s+", remainder, maxsplit=2, flags=re.I) if p.strip()]
    if not parts:
        return None, None
    title = parts[0] or None
    company = parts[1] if len(parts) > 1 else None
    if title and len(title) > 80:
        title = title[:80].rsplit(" ", 1)[0]
    return title, company


def _extract_experience(text: str, lines: list[str], sections: dict[str, int]) -> list[dict]:
    section_lines = _slice_section(lines, sections, "experience")
    pool = section_lines if section_lines else lines
    entries: list[dict] = []
    current_entry: dict | None = None
    for raw in pool:
        line = raw.strip()
        if not line:
            continue
        lowered = line.lower()
        if any(p.match(lowered) for _, p in SECTION_PATTERNS):
            if current_entry:
                entries.append(current_entry)
                current_entry = None
            continue
        range_m = DATE_RANGE_RE.search(line) or re.search(
            r"((?:19|20)\d{2})\s*(?:-|–|—|to)\s*((?:19|20)\d{2}|present|current|now)", line, re.I
        )
        if range_m and not BULLET_PREFIX_RE.match(line):
            if current_entry:
                entries.append(current_entry)
                current_entry = None
            start, end, current = _parse_date_range(range_m.group(0))
            remainder = (line[: range_m.start()] + " " + line[range_m.end() :]).strip(" ,|–-")
            title, company = _split_title_company(remainder)
            duration = None
            if start and end:
                duration = round(_months_between(start, end) / 12, 1)
            elif start and current:
                now = (datetime.now().year, datetime.now().month)
                duration = round(_months_between(start, now) / 12, 1)
            current_entry = {
                "title": title,
                "company": company,
                "startDate": f"{start[1]:02d}/{start[0]}" if start else None,
                "endDate": f"{end[1]:02d}/{end[0]}" if end else None,
                "durationYears": duration,
                "current": current,
                "bullets": [],
                "_start": start,
                "_end": end,
            }
        elif BULLET_PREFIX_RE.match(line) and current_entry is not None:
            cleaned = BULLET_PREFIX_RE.sub("", line)
            if cleaned and len(cleaned) > 8 and len(current_entry["bullets"]) < 8:
                current_entry["bullets"].append(cleaned[:280])
    if current_entry:
        entries.append(current_entry)
    # Prune entries that carry no usable signal (internal keys still intact —
    # the total-experience estimator consumes _start/_end before they are popped).
    pruned = [
        e for e in entries
        if e.get("title") or e.get("company") or e.get("_start") or e.get("bullets")
    ]
    return pruned[:15]


# ---------------------------------------------------------------------------
# Education / projects / certifications
# ---------------------------------------------------------------------------

def _extract_education(lines: list[str], sections: dict[str, int]) -> list[dict]:
    pool = _slice_section(lines, sections, "education")
    if not pool:
        pool = [l for l in lines if DEGREE_RE.search(l)]
    entries: list[dict] = []
    i = 0
    while i < len(pool) and len(entries) < 10:
        line = pool[i].strip()
        degree_m = DEGREE_RE.search(line)
        if degree_m:
            degree = degree_m.group(0).strip(" ,.")
            field_m = re.search(r"\b(?:in|of)\s+([A-Za-z&][A-Za-z&\s]{2,60})", line[degree_m.end():])
            field = field_m.group(1).strip(" ,.") if field_m else None
            window = " ".join(pool[i : i + 3])
            inst_m = INSTITUTION_RE.search(window)
            institution = None
            if inst_m:
                # Prefer the comma-separated segment that contains the keyword.
                for cand in pool[i : i + 3]:
                    if INSTITUTION_RE.search(cand):
                        segments = [s.strip() for s in cand.split(",")]
                        hit = next((s for s in segments if INSTITUTION_RE.search(s)), cand)
                        institution = hit.strip(" |•-–—*")
                        break
            years = sorted({int(y) for y in re.findall(r"\b(?:19|20)\d{2}\b", window)})[:4]
            start_year = years[0] if years else None
            end_year = years[1] if len(years) > 1 else None
            grade_m = GRADE_RE.search(window)
            grade = f"{grade_m.group(1).upper()} {grade_m.group(2)}{'%' if grade_m.group(3) == '%' else ''}" if grade_m else None
            entries.append({
                "degree": degree,
                "field": field[:60] if field else None,
                "institution": institution[:100] if institution else None,
                "startYear": start_year,
                "endYear": end_year,
                "grade": grade,
            })
            i += 2
        else:
            i += 1
    return entries


def _extract_projects(lines: list[str], sections: dict[str, int], skill_matcher) -> list[dict]:
    pool = _slice_section(lines, sections, "projects")
    if not pool:
        return []
    entries: list[dict] = []
    current: dict | None = None
    for raw in pool:
        line = raw.strip()
        if not line:
            continue
        if BULLET_PREFIX_RE.match(line) and current is not None:
            cleaned = BULLET_PREFIX_RE.sub("", line)
            if cleaned:
                if len(cleaned) > 8 and current["description"] is None:
                    current["description"] = cleaned[:400]
                else:
                    current["description"] = (current["description"] or "")[:400]
                for tech in skill_matcher(cleaned):
                    if tech not in current["technologies"]:
                        current["technologies"].append(tech)
        elif current is not None:
            entries.append(current)
            current = None
        if current is None and not BULLET_PREFIX_RE.match(line) and 3 < len(line) < 200:
            url_m = GENERIC_URL_RE.search(line) or PATH_URL_RE.search(line)
            head = line
            # "Name - description" and "Name: description" patterns.
            split_m = re.match(r"([^\-:\u2013\u2014]{3,60})\s*[-:\u2013\u2014]\s+(.+)$", line)
            if split_m:
                head, description = split_m.group(1), split_m.group(2)
            else:
                description = None
            current = {
                "name": BULLET_PREFIX_RE.sub("", head).split("http")[0].strip(" |,-\u2013\u2014:")[:80],
                "description": description[:400] if description else None,
                "technologies": skill_matcher(line),
                "url": url_m.group(0).rstrip(".,;") if url_m else None,
            }
    if current is not None:
        entries.append(current)
    return [e for e in entries if e["name"]][:10]


def _extract_certifications(lines: list[str], sections: dict[str, int]) -> list[dict]:
    pool = _slice_section(lines, sections, "certifications")
    candidates = pool if pool else [l for l in lines if CERT_KEYWORD_RE.search(l) or CERT_PROVIDER_RE.search(l)]
    entries: list[dict] = []
    for raw in candidates:
        line = raw.strip()
        if not line or len(line) < 8 or line.lower().startswith(("experience", "education", "skills")):
            continue
        if not (CERT_KEYWORD_RE.search(line) or CERT_PROVIDER_RE.search(line)):
            continue
        year_m = re.search(r"\b((?:19|20)\d{2})\b", line)
        issuer_m = CERT_PROVIDER_RE.search(line)
        name = BULLET_PREFIX_RE.sub("", line)
        name = re.sub(r"\b((?:19|20)\d{2})\b\s*$", "", name).strip(" |,-–—:")
        entries.append({
            "name": name[:120],
            "issuer": issuer_m.group(0) if issuer_m else None,
            "year": int(year_m.group(1)) if year_m else None,
        })
        if len(entries) >= 10:
            break
    return entries


def _build_summary(lines: list[str], sections: dict[str, int], total_years: float | None) -> str | None:
    summary_lines = _slice_section(lines, sections, "summary")
    if summary_lines:
        text = " ".join(s.strip() for s in summary_lines if s.strip())
        sentences = re.split(r"(?<=[.!?])\s+", text)
        out = " ".join(sentences[:3]).strip()
        return out[:420] or None
    return None


# ---------------------------------------------------------------------------
# Service
# ---------------------------------------------------------------------------

class ResumeParserService:
    """Turns raw resume text into a structured profile (heuristic engine)."""

    def parse(
        self,
        text: str,
        file_name: str | None = None,
        mime_type: str | None = None,
        skill_matcher=None,
    ) -> dict:
        normalized = _normalize(text)
        if len(normalized) < 20:
            raise ValueError("Text too short to parse (minimum 20 characters).")
        lines = [l for l in normalized.split("\n")]
        sections = _detect_sections(lines)

        contact = _extract_contact(normalized, lines)
        experience = _extract_experience(normalized, lines, sections)
        # Estimate BEFORE the internal _start/_end keys are stripped below.
        total_years = _estimate_total_experience(normalized, experience)
        for entry in experience:
            entry.pop("_start", None)
            entry.pop("_end", None)
        education = _extract_education(lines, sections)
        projects = (
            _extract_projects(lines, sections, skill_matcher)
            if skill_matcher
            else _extract_projects(lines, sections, lambda _t: [])
        )
        certifications = _extract_certifications(lines, sections)
        summary = _build_summary(lines, sections, total_years)

        return {
            "contact": contact,
            "education": education,
            "experience": experience,
            "projects": projects,
            "certifications": certifications,
            "summary": summary,
            "totalExperienceYears": total_years,
            "engine": ENGINE_ID,
            "sectionsDetected": sorted(sections.keys()),
        }

    def _llm_enrich(self, structured: dict, text: str) -> dict | None:
        """Optional LLM refinement seam.

        Returns ``None`` unless an OpenAI-compatible key is configured AND the
        LLM enrichment pipeline has landed. The heuristic result is always the
        baseline, so callers must treat ``None`` as "use the heuristic output".
        """
        from app.core.config import settings

        if settings.fallback_mode:
            return None
        # LLM-assisted parsing lands with a later phase; heuristic output is
        # returned unchanged and honestly labelled.
        return None
