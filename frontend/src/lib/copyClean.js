// Clean markdown + LaTeX for clipboard so pasted text reads naturally.

const LATEX_SYMBOLS = {
  "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ",
  "\\epsilon": "ε", "\\theta": "θ", "\\lambda": "λ", "\\mu": "μ",
  "\\pi": "π", "\\sigma": "σ", "\\tau": "τ", "\\phi": "φ", "\\omega": "ω",
  "\\Delta": "Δ", "\\Sigma": "Σ", "\\Omega": "Ω", "\\Pi": "Π",
  "\\infty": "∞", "\\approx": "≈", "\\neq": "≠", "\\leq": "≤", "\\geq": "≥",
  "\\times": "×", "\\div": "÷", "\\pm": "±", "\\cdot": "·",
  "\\rightarrow": "→", "\\leftarrow": "←", "\\Rightarrow": "⇒",
  "\\sqrt": "√", "\\sum": "Σ", "\\prod": "∏", "\\int": "∫",
  "\\partial": "∂", "\\nabla": "∇", "\\forall": "∀", "\\exists": "∃",
  "\\in": "∈", "\\notin": "∉", "\\subset": "⊂", "\\cup": "∪", "\\cap": "∩",
  "\\quad": " ", "\\qquad": "  ", "\\,": " ", "\\;": " ", "\\!": "",
  "\\text": "", "\\mathrm": "", "\\mathbf": "", "\\mathit": "",
  "\\left": "", "\\right": "", "\\frac": "",
};

function cleanLatex(tex) {
  let s = tex;
  // \frac{a}{b} → (a)/(b)
  s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, "($1)/($2)");
  // \sqrt{x} → √(x)
  s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, "√($1)");
  // x^{n} → x^n, x_{n} → x_n
  s = s.replace(/\^?\{([^{}]+)\}/g, "$1");
  s = s.replace(/_?\{([^{}]+)\}/g, "$1");
  // Named symbols
  for (const [cmd, ch] of Object.entries(LATEX_SYMBOLS)) {
    // Match command followed by word boundary or space or brace
    s = s.split(cmd).join(ch);
  }
  // \text{...} already handled by symbol table, clean leftover braces
  s = s.replace(/[{}]/g, "");
  // Clean double spaces
  s = s.replace(/ {2,}/g, " ");
  return s.trim();
}

export function cleanForCopy(md) {
  let s = md;

  // Block LaTeX: \[ ... \] or $$ ... $$ → cleaned on own line
  s = s.replace(/\\\[(.+?)\\\]/gs, (_, tex) => cleanLatex(tex));
  s = s.replace(/\$\$(.+?)\$\$/gs, (_, tex) => cleanLatex(tex));

  // Inline LaTeX: $...$ or \( ... \)
  s = s.replace(/\\\((.+?)\\\)/g, (_, tex) => cleanLatex(tex));
  s = s.replace(/(?<!\$)\$(?!\$)(.+?)\$/g, (_, tex) => cleanLatex(tex));

  // Code blocks first (before inline code strips backticks)
  s = s.replace(/```\w*\n?([\s\S]*?)```/g, (_, code) => code.trim());

  // Headings: ### Title → Title
  s = s.replace(/^#{1,6}\s+/gm, "");

  // Bold/italic: **text** → text, *text* → text, __text__ → text, _text_ → text
  s = s.replace(/\*\*(.+?)\*\*/g, "$1");
  s = s.replace(/\*(.+?)\*/g, "$1");
  s = s.replace(/__(.+?)__/g, "$1");

  // Inline code: `code` → code
  s = s.replace(/`([^`]+)`/g, "$1");

  // Bullet lists: - item → • item
  s = s.replace(/^(\s*)[-*]\s+/gm, "$1• ");

  // Blockquotes: > text → text
  s = s.replace(/^>\s?/gm, "");

  // Horizontal rules
  s = s.replace(/^---+$/gm, "");

  // Links: [text](url) → text
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // Images: ![alt](url) → (alt)
  s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");

  // Clean up multiple blank lines
  s = s.replace(/\n{3,}/g, "\n\n");

  return s.trim();
}
