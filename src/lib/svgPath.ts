export interface PathPoint {
  x: number;
  y: number;
  role: 'anchor' | 'control';
}

export interface PathCommand {
  type: 'M' | 'L' | 'Q' | 'C' | 'Z';
  points: PathPoint[];
}

const TOKEN_RE = /([a-zA-Z])|([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/g;

export function parseSvgPath(d: string): PathCommand[] {
  if (!d || !d.trim()) return [];
  const tokens: string[] = [];
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(d)) !== null) {
    tokens.push(match[0]);
  }

  const commands: PathCommand[] = [];
  let i = 0;
  let currentCmd = '';
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;

  const nextNum = () => parseFloat(tokens[i++] || '0');
  const isCmd = (t: string) => /^[a-zA-Z]$/.test(t);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      currentCmd = tokens[i++];
    }

    if (currentCmd === 'Z' || currentCmd === 'z') {
      commands.push({ type: 'Z', points: [] });
      cx = sx;
      cy = sy;
      currentCmd = '';
      continue;
    }

    if (i >= tokens.length || isCmd(tokens[i])) continue;

    switch (currentCmd) {
      case 'M': {
        const x = nextNum();
        const y = nextNum();
        cx = x;
        cy = y;
        sx = x;
        sy = y;
        commands.push({ type: 'M', points: [{ x, y, role: 'anchor' }] });
        currentCmd = 'L';
        break;
      }
      case 'm': {
        const x = cx + nextNum();
        const y = cy + nextNum();
        cx = x;
        cy = y;
        sx = x;
        sy = y;
        commands.push({ type: 'M', points: [{ x, y, role: 'anchor' }] });
        currentCmd = 'l';
        break;
      }
      case 'L': {
        const x = nextNum();
        const y = nextNum();
        cx = x;
        cy = y;
        commands.push({ type: 'L', points: [{ x, y, role: 'anchor' }] });
        break;
      }
      case 'l': {
        const x = cx + nextNum();
        const y = cy + nextNum();
        cx = x;
        cy = y;
        commands.push({ type: 'L', points: [{ x, y, role: 'anchor' }] });
        break;
      }
      case 'H': {
        const x = nextNum();
        cx = x;
        commands.push({ type: 'L', points: [{ x, y: cy, role: 'anchor' }] });
        break;
      }
      case 'h': {
        const x = cx + nextNum();
        cx = x;
        commands.push({ type: 'L', points: [{ x, y: cy, role: 'anchor' }] });
        break;
      }
      case 'V': {
        const y = nextNum();
        cy = y;
        commands.push({ type: 'L', points: [{ x: cx, y, role: 'anchor' }] });
        break;
      }
      case 'v': {
        const y = cy + nextNum();
        cy = y;
        commands.push({ type: 'L', points: [{ x: cx, y, role: 'anchor' }] });
        break;
      }
      case 'Q': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x = nextNum();
        const y = nextNum();
        cx = x;
        cy = y;
        commands.push({
          type: 'Q',
          points: [
            { x: x1, y: y1, role: 'control' },
            { x, y, role: 'anchor' },
          ],
        });
        break;
      }
      case 'q': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x = cx + nextNum();
        const y = cy + nextNum();
        cx = x;
        cy = y;
        commands.push({
          type: 'Q',
          points: [
            { x: x1, y: y1, role: 'control' },
            { x, y, role: 'anchor' },
          ],
        });
        break;
      }
      case 'C': {
        const x1 = nextNum();
        const y1 = nextNum();
        const x2 = nextNum();
        const y2 = nextNum();
        const x = nextNum();
        const y = nextNum();
        cx = x;
        cy = y;
        commands.push({
          type: 'C',
          points: [
            { x: x1, y: y1, role: 'control' },
            { x: x2, y: y2, role: 'control' },
            { x, y, role: 'anchor' },
          ],
        });
        break;
      }
      case 'c': {
        const x1 = cx + nextNum();
        const y1 = cy + nextNum();
        const x2 = cx + nextNum();
        const y2 = cy + nextNum();
        const x = cx + nextNum();
        const y = cy + nextNum();
        cx = x;
        cy = y;
        commands.push({
          type: 'C',
          points: [
            { x: x1, y: y1, role: 'control' },
            { x: x2, y: y2, role: 'control' },
            { x, y, role: 'anchor' },
          ],
        });
        break;
      }
      default: {
        // Skip unsupported command token
        i++;
        break;
      }
    }
  }

  return commands;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function serializeSvgPath(commands: PathCommand[]): string {
  return commands
    .map((cmd) => {
      if (cmd.type === 'Z') return 'Z';
      const coords = cmd.points.map((p) => `${round2(p.x)} ${round2(p.y)}`).join(' ');
      return `${cmd.type}${coords}`;
    })
    .join(' ');
}

export function getPathBBox(commands: PathCommand[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const cmd of commands) {
    for (const pt of cmd.points) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0, cx: 0, cy: 0 };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

export function mapPathPoints(
  d: string,
  fn: (pt: PathPoint, cmdIndex: number, ptIndex: number) => { x: number; y: number }
): string {
  const cmds = parseSvgPath(d);
  const next = cmds.map((cmd, ci) => ({
    ...cmd,
    points: cmd.points.map((pt, pi) => {
      const mapped = fn(pt, ci, pi);
      return { ...pt, x: mapped.x, y: mapped.y };
    }),
  }));
  return serializeSvgPath(next);
}

export function translatePath(d: string, dx: number, dy: number): string {
  return mapPathPoints(d, (pt) => ({ x: pt.x + dx, y: pt.y + dy }));
}

export function scalePathFromOrigin(d: string, scale: number): string {
  if (scale === 1) return d;
  return mapPathPoints(d, (pt) => ({
    x: pt.x * scale,
    y: pt.y * scale,
  }));
}

export function scalePath(d: string, sx: number, sy: number): string {
  const cmds = parseSvgPath(d);
  const bbox = getPathBBox(cmds);
  return mapPathPoints(d, (pt) => ({
    x: bbox.cx + (pt.x - bbox.cx) * sx,
    y: bbox.cy + (pt.y - bbox.cy) * sy,
  }));
}

export function flipPath(d: string, axis: 'x' | 'y'): string {
  const cmds = parseSvgPath(d);
  const bbox = getPathBBox(cmds);
  return mapPathPoints(d, (pt) => ({
    x: axis === 'x' ? bbox.cx * 2 - pt.x : pt.x,
    y: axis === 'y' ? bbox.cy * 2 - pt.y : pt.y,
  }));
}

export function slantPath(d: string, angleDeg: number): string {
  const tan = Math.tan((angleDeg * Math.PI) / 180);
  // y is negative above baseline in screen/SVG coordinates, so -pt.y * tan slants top right for positive angle
  return mapPathPoints(d, (pt) => ({
    x: pt.x - pt.y * tan,
    y: pt.y,
  }));
}

export function updateCommandPoint(
  d: string,
  cmdIndex: number,
  ptIndex: number,
  x: number,
  y: number
): string {
  return mapPathPoints(d, (pt, ci, pi) => (ci === cmdIndex && pi === ptIndex ? { x, y } : pt));
}
