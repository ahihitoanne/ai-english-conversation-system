"use client";

const EMAIL_DOMAINS = [
  "gmail.com",
  "student.hcmus.edu.vn",
  "vocabtalk.edu.vn",
  "outlook.com",
];

interface EmailSuggestionsProps {
  value: string;
  onSelect: (fullEmail: string) => void;
}

export function EmailSuggestions({ value, onSelect }: EmailSuggestionsProps) {
  const atIndex = value.indexOf("@");
  if (atIndex <= 0 || value.indexOf("@", atIndex + 1) !== -1) return null;

  const localPart = value.slice(0, atIndex).trim();
  const domainPart = value.slice(atIndex + 1).toLowerCase();
  if (!localPart) return null;

  const matches = EMAIL_DOMAINS.filter(
    (domain) => domain.startsWith(domainPart) && domain !== domainPart,
  );
  if (matches.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 pt-1.5" role="listbox" aria-label="Gợi ý tên miền email">
      {matches.map((domain) => {
        const candidate = `${localPart}@${domain}`;
        return (
          <button
            key={domain}
            type="button"
            role="option"
            aria-selected={false}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(candidate);
            }}
            className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-primary hover:text-primary-foreground hover:border-transparent transition-colors"
          >
            {candidate}
          </button>
        );
      })}
    </div>
  );
}
