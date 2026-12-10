import React from 'react';

export interface TextRunSegment {
  text: string;
  italic: boolean;
  script: 'normal' | 'sub' | 'sup';
}

function applyCombinerBar(str: string): string {
  // Преобразует \bar{3} или \bar 3 в символ с комбинирующим макроном (3\u0304)
  return str
    .replace(/\\bar\{([^}]+)\}/g, (_, inner: string) =>
      [...inner].map((ch) => `${ch}\u0304`).join(''),
    )
    .replace(/\\bar\s+([0-9A-Za-z])/g, '$1\u0304');
}

function replaceBasicLatexTokens(src: string): string {
  return applyCombinerBar(src)
    .replace(/\\%/g, '%')
    .replace(/\\times/g, '×')
    .replace(/\\cdot/g, '·')
    .replace(/\\pm/g, '±')
    .replace(/\\theta/g, 'θ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\chi/g, 'χ')
    .replace(/\\AA/g, 'Å')
    .replace(/\\deg/g, '°');
}

function parseMathSegment(mathExpr: string, out: TextRunSegment[]): void {
  const cleaned = replaceBasicLatexTokens(mathExpr);
  let i = 0;
  while (i < cleaned.length) {
    if (cleaned.startsWith('\\text{', i)) {
      const close = cleaned.indexOf('}', i + 6);
      if (close !== -1) {
        out.push({ text: cleaned.slice(i + 6, close), italic: false, script: 'normal' });
        i = close + 1;
        continue;
      }
    }
    if ((cleaned[i] === '_' || cleaned[i] === '^') && i + 1 < cleaned.length) {
      const script: 'sub' | 'sup' = cleaned[i] === '_' ? 'sub' : 'sup';
      let content = '';
      if (cleaned[i + 1] === '{') {
        const close = cleaned.indexOf('}', i + 2);
        if (close !== -1) {
          content = cleaned.slice(i + 2, close);
          i = close + 1;
        } else {
          content = cleaned.slice(i + 2);
          i = cleaned.length;
        }
      } else {
        content = cleaned[i + 1];
        i += 2;
      }
      // Внутри химических формул индексы вида _2, ^{3+} обычно прямые, переменные вида _{wp} — курсивные
      const isLettersOnly = /^[A-Za-z]+$/.test(content);
      out.push({ text: content, italic: isLettersOnly, script });
      continue;
    }

    // Обычный символ внутри математического режима: буквы — курсив, цифры и знаки — прямые
    const ch = cleaned[i];
    const isLetter = /^[A-Za-z]$/.test(ch);
    const prev = out[out.length - 1];
    if (prev && prev.script === 'normal' && prev.italic === isLetter) {
      prev.text += ch;
    } else {
      out.push({ text: ch, italic: isLetter, script: 'normal' });
    }
    i += 1;
  }
}

export function parseRichTextRuns(input: string): TextRunSegment[] {
  const segments: TextRunSegment[] = [];
  const normalized = replaceBasicLatexTokens(input);
  let i = 0;
  while (i < normalized.length) {
    if (normalized[i] === '$') {
      const close = normalized.indexOf('$', i + 1);
      if (close !== -1) {
        parseMathSegment(normalized.slice(i + 1, close), segments);
        i = close + 1;
        continue;
      }
      // Незакрытый '$' трактуется как обычный символ (предотвращает зависание при вводе)
      segments.push({ text: '$', italic: false, script: 'normal' });
      i += 1;
      continue;
    }
    if (normalized[i] === '*') {
      const close = normalized.indexOf('*', i + 1);
      if (close !== -1) {
        segments.push({ text: normalized.slice(i + 1, close), italic: true, script: 'normal' });
        i = close + 1;
        continue;
      }
      segments.push({ text: '*', italic: false, script: 'normal' });
      i += 1;
      continue;
    }
    let nextSpecial = normalized.length;
    const nextDollar = normalized.indexOf('$', i + 1);
    const nextStar = normalized.indexOf('*', i + 1);
    if (nextDollar !== -1 && nextDollar < nextSpecial) nextSpecial = nextDollar;
    if (nextStar !== -1 && nextStar < nextSpecial) nextSpecial = nextStar;

    const end = Math.max(nextSpecial, i + 1);
    const chunk = normalized.slice(i, end);
    if (chunk) {
      segments.push({ text: chunk, italic: false, script: 'normal' });
    }
    i = end;
  }
  return segments;
}

export interface MathSvgTextProps {
  text: string;
  x: number;
  y: number;
  fontSizePx: number;
  fill?: string;
  textAnchor?: 'start' | 'middle' | 'end';
  dominantBaseline?: 'auto' | 'middle' | 'hanging' | 'central';
  fontWeight?: 'normal' | 'bold' | number;
  transform?: string;
  className?: string;
}

/**
 * Рендерит формулы в SVG строго через числовой ``dy`` на ``<tspan>`` с возвратом
 * базовой линии к 0 (совместимо с ``svg2pdf.js`` и растеризацией в Canvas/PNG).
 */
export const MathSvgText: React.FC<MathSvgTextProps> = ({
  text,
  x,
  y,
  fontSizePx,
  fill = '#111111',
  textAnchor = 'start',
  dominantBaseline = 'auto',
  fontWeight = 'normal',
  transform,
  className,
}) => {
  const runs = parseRichTextRuns(text);
  let currentOffsetPx = 0;
  const subShift = Math.round(fontSizePx * 0.25 * 100) / 100;
  const supShift = -Math.round(fontSizePx * 0.34 * 100) / 100;
  const scriptFontSize = Math.round(fontSizePx * 0.72 * 100) / 100;

  return (
    <text
      x={x}
      y={y}
      fill={fill}
      fontSize={fontSizePx}
      fontWeight={fontWeight}
      textAnchor={textAnchor}
      dominantBaseline={dominantBaseline}
      transform={transform}
      className={className}
    >
      {runs.map((run, idx) => {
        const targetOffset =
          run.script === 'sub' ? subShift : run.script === 'sup' ? supShift : 0;
        const dy = Math.round((targetOffset - currentOffsetPx) * 100) / 100;
        currentOffsetPx = targetOffset;
        return (
          <tspan
            key={`${idx}-${run.text}`}
            dy={dy !== 0 ? dy : undefined}
            fontSize={run.script === 'normal' ? undefined : scriptFontSize}
            fontStyle={run.italic ? 'italic' : 'normal'}
          >
            {run.text}
          </tspan>
        );
      })}
    </text>
  );
};
