
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { GameState, LocationAction, LocationId, Furniture, CharacterId, Character } from '../types';
import { LOCATIONS } from '../constants';
import { useTheme } from '../contexts/ThemeContext';
import { isCleanUiTheme } from '../engine/uiTheme';

interface DormPageProps {
  gameState: GameState;
  onAction: (action: LocationAction) => void;
  onLeave: () => void;
  onPlayerMove: (newPosition: { x: number; y: number }) => void;
  onNpcMove: (newPosition: { x: number; y: number }) => void;
  onNpcInteract: (furnitureId: string | null) => void;
  onUpdateFurniture: (newFurniture: Furniture[]) => void;
  onAddLog: (text: string) => void;
}

// --- CONFIG & CONSTANTS ---
const ROOM_WIDTH = 500;
const ROOM_HEIGHT = 500;
const GRID_SIZE = 25; 
const MOVE_SPEED = 4.5;
const NPC_MOVE_SPEED = 2.5; 
const MIN_FURNITURE_SIZE = 50;
const MAX_FURNITURE_SIZE = 250;
const MIN_CHAR_DIST = 30; 

// --- UTILS ---
type Point = { x: number; y: number };

const getGridCoords = (p: Point) => ({ x: Math.floor(p.x / GRID_SIZE), y: Math.floor(p.y / GRID_SIZE) });
const getCenterCoords = (g: Point) => ({ x: g.x * GRID_SIZE + GRID_SIZE/2, y: g.y * GRID_SIZE + GRID_SIZE/2 });
const getDistance = (a: Point, b: Point) => Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));

// --- PATHFINDING (A* + Raycast) ---
const isBlocked = (gx: number, gy: number, grid: boolean[][]) => {
    if (gx < 0 || gx >= ROOM_WIDTH / GRID_SIZE || gy < 0 || gy >= ROOM_HEIGHT / GRID_SIZE) return true;
    return grid[gx][gy];
};

const checkLineOfSight = (start: Point, end: Point, grid: boolean[][]): boolean => {
    const dx = Math.abs(end.x - start.x);
    const dy = Math.abs(end.y - start.y);
    const steps = Math.ceil(Math.sqrt(dx*dx + dy*dy) / (GRID_SIZE / 2));
    
    for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 0 : i / steps;
        const cx = start.x + (end.x - start.x) * t;
        const cy = start.y + (end.y - start.y) * t;
        const gx = Math.floor(cx / GRID_SIZE);
        const gy = Math.floor(cy / GRID_SIZE);
        if (isBlocked(gx, gy, grid)) return false;
    }
    return true;
};

const getNeighbors = (node: Point, grid: boolean[][]) => {
    const dirs = [
        { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 },
        { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 }
    ];
    return dirs
        .map(d => ({ x: node.x + d.x, y: node.y + d.y }))
        .filter(n => !isBlocked(n.x, n.y, grid));
};

const findPath = (start: Point, endWorld: Point, grid: boolean[][]): Point[] => {
    let startGrid = getGridCoords(start);
    let endGrid = getGridCoords(endWorld);
    
    if (isBlocked(startGrid.x, startGrid.y, grid)) {
        let bestNeighbor = startGrid;
        let minDist = Infinity;
        for(let dx = -1; dx <= 1; dx++){
            for(let dy = -1; dy <= 1; dy++){
                const nx = startGrid.x + dx;
                const ny = startGrid.y + dy;
                if (!isBlocked(nx, ny, grid)) {
                    const d = Math.abs(nx - startGrid.x) + Math.abs(ny - startGrid.y);
                    if (d < minDist) { minDist = d; bestNeighbor = {x: nx, y: ny}; }
                }
            }
        }
        startGrid = bestNeighbor;
    }

    if (isBlocked(endGrid.x, endGrid.y, grid)) {
        let found = false;
        for (let r = 1; r <= 3; r++) {
            for (let dx = -r; dx <= r; dx++) {
                for (let dy = -r; dy <= r; dy++) {
                    const nx = endGrid.x + dx;
                    const ny = endGrid.y + dy;
                    if (!isBlocked(nx, ny, grid)) {
                        endGrid = { x: nx, y: ny };
                        found = true;
                        break;
                    }
                }
                if (found) break;
            }
            if (found) break;
        }
        if (!found) return [];
    }

    const openSet = [startGrid];
    const cameFrom = new Map<string, Point>();
    const gScore = new Map<string, number>();
    const fScore = new Map<string, number>();
    const toKey = (p: Point) => `${p.x},${p.y}`;
    
    gScore.set(toKey(startGrid), 0);
    fScore.set(toKey(startGrid), 0);

    while (openSet.length > 0) {
        openSet.sort((a, b) => (fScore.get(toKey(a)) ?? Infinity) - (fScore.get(toKey(b)) ?? Infinity));
        const current = openSet.shift()!;
        
        if (current.x === endGrid.x && current.y === endGrid.y) {
            const path: Point[] = [];
            let curr: Point | undefined = current;
            while (curr) {
                path.push(getCenterCoords(curr));
                curr = cameFrom.get(toKey(curr));
            }
            return path.reverse();
        }

        for (const neighbor of getNeighbors(current, grid)) {
            const tentativeG = (gScore.get(toKey(current)) ?? Infinity) + 1;
            if (tentativeG < (gScore.get(toKey(neighbor)) ?? Infinity)) {
                cameFrom.set(toKey(neighbor), current);
                gScore.set(toKey(neighbor), tentativeG);
                const h = Math.abs(neighbor.x - endGrid.x) + Math.abs(neighbor.y - endGrid.y);
                fScore.set(toKey(neighbor), tentativeG + h);
                if (!openSet.some(p => p.x === neighbor.x && p.y === neighbor.y)) {
                    openSet.push(neighbor);
                }
            }
        }
    }
    return [];
};

// --- RENDERABLE ENTITY COMPONENT ---
const Entity: React.FC<{
    x: number;
    y: number;
    width: number;
    height: number; 
    zIndexOffset?: number;
    className?: string;
    style?: React.CSSProperties;
    children: React.ReactNode;
    onClick?: (e: React.MouseEvent) => void;
    onMouseDown?: (e: React.MouseEvent) => void;
    showBorder?: boolean;
    onResizeStart?: (e: React.MouseEvent) => void;
}> = ({ x, y, width, height, zIndexOffset = 0, className, style, children, onClick, onMouseDown, showBorder, onResizeStart }) => {
    const zIndex = Math.floor(y + height) + zIndexOffset;
    return (
        <div
            onClick={onClick}
            onMouseDown={onMouseDown}
            className={`absolute ${className || ''}`}
            style={{
                left: x,
                top: y,
                width: width,
                height: height,
                zIndex: zIndex,
                ...style
            }}
        >
            {showBorder && (
                <>
                    <div className="absolute inset-0 border-2 border-dashed border-amber-300/60 opacity-60 pointer-events-none rounded bg-amber-500/10" />
                    {onResizeStart && (
                        <div 
                            className="absolute -bottom-1.5 -right-1.5 w-4 h-4 bg-amber-500 border-2 border-white cursor-nwse-resize z-50 rounded-full shadow-sm hover:scale-125 transition-transform"
                            onMouseDown={onResizeStart}
                        />
                    )}
                </>
            )}
            {children}
        </div>
    );
};

// --- MAIN PAGE COMPONENT ---
export const DormPage: React.FC<DormPageProps> = ({ gameState, onAction, onLeave, onPlayerMove, onNpcMove, onUpdateFurniture, onAddLog }) => {
    const { currentTheme } = useTheme();
    const isRetro = currentTheme.id === 'RETRO_TERMINAL';
    const isCleanUi = isCleanUiTheme(currentTheme.id);
    const isIndustrial = isRetro || isCleanUi;

    const playerPosRef = useRef(gameState.playerPosition);
    const playerPathRef = useRef<Point[]>([]);
    const playerFacingRef = useRef<'left' | 'right'>('right');
    const isPlayerMovingRef = useRef(false);

    const npcPosRef = useRef(gameState.npcPosition || { x: 380, y: 150 });
    const npcPathRef = useRef<Point[]>([]);
    const npcFacingRef = useRef<'left' | 'right'>('left');
    const isNpcMovingRef = useRef(false);
    const npcTargetNameRef = useRef<string | null>(null);

    const npcInDormRef = useRef(gameState.npcInDorm);
    const charactersRef = useRef(gameState.characters);

    const reqRef = useRef<number>(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);

    const [visualPlayerPos, setVisualPlayerPos] = useState(gameState.playerPosition);
    const [visualNpcPos, setVisualNpcPos] = useState(gameState.npcPosition || { x: 380, y: 150 });
    const [clickTarget, setClickTarget] = useState<Point | null>(null);
    const [editMode, setEditMode] = useState(false);
    
    const [tempFurniture, setTempFurniture] = useState(gameState.furniture);
    const [dragId, setDragId] = useState<string | null>(null);
    const [resizeId, setResizeId] = useState<string | null>(null);
    
    const dragOffsetRef = useRef({ x: 0, y: 0 });
    const resizeStartRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
    const roomRef = useRef<HTMLDivElement>(null);

    // --- SCALING LOGIC ---
    useEffect(() => {
        const handleResize = () => {
            if (containerRef.current) {
                const { clientWidth, clientHeight } = containerRef.current;
                const availableW = clientWidth; // Full width
                const availableH = clientHeight; // Full height
                const scaleW = availableW / ROOM_WIDTH;
                const scaleH = availableH / ROOM_HEIGHT;
                const newScale = Math.min(scaleW, scaleH, 1.2); 
                setScale(Math.max(0.5, newScale));
            }
        };
        
        const observer = new ResizeObserver(handleResize);
        if (containerRef.current) observer.observe(containerRef.current);
        handleResize(); // Initial check

        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        charactersRef.current = gameState.characters;
        npcInDormRef.current = gameState.npcInDorm;
    }, [gameState.characters, gameState.npcInDorm]);

    const collisionGrid = useMemo(() => {
        const cols = ROOM_WIDTH / GRID_SIZE;
        const rows = ROOM_HEIGHT / GRID_SIZE;
        const grid = Array(cols).fill(false).map(() => Array(rows).fill(false));
        
        const furniture = editMode ? tempFurniture : gameState.furniture;
        furniture.forEach(f => {
            // STRICT BOX COLLISION
            const padding = 2;
            const gx1 = Math.floor((f.x + padding) / GRID_SIZE);
            const gy1 = Math.floor((f.y + padding) / GRID_SIZE); 
            const gx2 = Math.ceil((f.x + f.width - padding) / GRID_SIZE);
            const gy2 = Math.ceil((f.y + f.height - padding) / GRID_SIZE);

            for (let x = gx1; x < gx2; x++) {
                for (let y = gy1; y < gy2; y++) {
                    if (x >= 0 && x < cols && y >= 0 && y < rows) grid[x][y] = true;
                }
            }
        });
        return grid;
    }, [editMode, tempFurniture, gameState.furniture]);

    const gameLoop = useCallback(() => {
        let active = false;

        if (isPlayerMovingRef.current) {
            active = true;
            if (playerPathRef.current.length > 0) {
                const target = playerPathRef.current[0];
                const current = playerPosRef.current;
                const dx = target.x - current.x;
                const dy = target.y - current.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist <= MOVE_SPEED) {
                    playerPosRef.current = target;
                    playerPathRef.current.shift();
                } else {
                    const moveX = (dx / dist) * MOVE_SPEED;
                    const moveY = (dy / dist) * MOVE_SPEED;
                    let nextPos = { x: current.x + moveX, y: current.y + moveY };
                    
                    if (npcInDormRef.current) {
                        const npcPos = npcPosRef.current;
                        const charDist = getDistance(nextPos, npcPos);
                        
                        if (charDist < MIN_CHAR_DIST) {
                            let angle = Math.atan2(nextPos.y - npcPos.y, nextPos.x - npcPos.x);
                            nextPos.x = npcPos.x + Math.cos(angle) * MIN_CHAR_DIST;
                            nextPos.y = npcPos.y + Math.sin(angle) * MIN_CHAR_DIST;
                        }
                    }

                    playerPosRef.current = nextPos;
                    if (moveX > 0.1) playerFacingRef.current = 'right';
                    if (moveX < -0.1) playerFacingRef.current = 'left';
                }
                setVisualPlayerPos({ ...playerPosRef.current });
            } else {
                isPlayerMovingRef.current = false;
                setClickTarget(null);
                onPlayerMove(playerPosRef.current);
            }
        }

        if (isNpcMovingRef.current && npcInDormRef.current) {
            active = true;
            if (npcPathRef.current.length > 0) {
                const target = npcPathRef.current[0];
                const current = npcPosRef.current;
                const dx = target.x - current.x;
                const dy = target.y - current.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist <= NPC_MOVE_SPEED) {
                    npcPosRef.current = target;
                    npcPathRef.current.shift();
                } else {
                    const moveX = (dx / dist) * NPC_MOVE_SPEED;
                    const moveY = (dy / dist) * NPC_MOVE_SPEED;
                    let nextPos = { x: current.x + moveX, y: current.y + moveY };

                    const playerPos = playerPosRef.current;
                    const charDist = getDistance(nextPos, playerPos);
                    
                    if (charDist < MIN_CHAR_DIST) {
                        let angle = Math.atan2(nextPos.y - playerPos.y, nextPos.x - playerPos.x);
                        nextPos.x = playerPos.x + Math.cos(angle) * MIN_CHAR_DIST;
                        nextPos.y = playerPos.y + Math.sin(angle) * MIN_CHAR_DIST;
                    }

                    npcPosRef.current = nextPos;
                    if (moveX > 0.1) npcFacingRef.current = 'right';
                    if (moveX < -0.1) npcFacingRef.current = 'left';
                }
                setVisualNpcPos({ ...npcPosRef.current });
            } else {
                isNpcMovingRef.current = false;
                if (npcTargetNameRef.current) {
                    const charName = charactersRef.current[npcInDormRef.current!].name;
                    onAddLog(`${charName} 走到了 ${npcTargetNameRef.current} 旁。`);
                    npcTargetNameRef.current = null;
                }
                onNpcMove(npcPosRef.current);
            }
        }

        if (active) {
            reqRef.current = requestAnimationFrame(gameLoop);
        } else {
            reqRef.current = 0;
        }
    }, [onPlayerMove, onNpcMove, onAddLog]); 

    const startLoop = useCallback(() => {
        if (reqRef.current === 0) {
            reqRef.current = requestAnimationFrame(gameLoop);
        }
    }, [gameLoop]);

    const moveTo = (targetX: number, targetY: number) => {
        const start = playerPosRef.current;
        const target = { x: targetX, y: targetY };
        let path: Point[] = [];
        if (checkLineOfSight(start, target, collisionGrid)) {
            path = [target];
        } else {
            path = findPath(start, target, collisionGrid);
            if (path.length === 0 && !isBlocked(Math.floor(targetX/GRID_SIZE), Math.floor(targetY/GRID_SIZE), collisionGrid)) {
                 path = [target];
            }
        }
        if (path.length > 0) {
            playerPathRef.current = path;
            setClickTarget(target);
            isPlayerMovingRef.current = true;
            startLoop();
            return true;
        }
        return false;
    };

    const handleMapClick = (e: React.MouseEvent) => {
        if (editMode || !roomRef.current) return;
        const rect = roomRef.current.getBoundingClientRect();
        const tx = (e.clientX - rect.left) / scale;
        const ty = (e.clientY - rect.top) / scale;

        if (!moveTo(tx, ty)) {
            onAddLog("无法到达该位置。");
        }
    };
    
    const handleNpcClick = (e: React.MouseEvent) => {
        if (editMode || !gameState.npcInDorm) return;
        e.stopPropagation();

        const npc = npcPosRef.current;
        const player = playerPosRef.current;
        const charName = charactersRef.current[gameState.npcInDorm].name;

        const dx = player.x - npc.x;
        const dy = player.y - npc.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist === 0) return;

        const touchDist = MIN_CHAR_DIST;
        const tx = npc.x + (dx / dist) * touchDist;
        const ty = npc.y + (dy / dist) * touchDist;
        
        playerPathRef.current = [{ x: tx, y: ty }];
        
        if (dist > 100 && !checkLineOfSight(player, {x: tx, y: ty}, collisionGrid)) {
             const path = findPath(player, { x: tx, y: ty }, collisionGrid);
             if (path.length > 0) {
                 path[path.length - 1] = { x: tx, y: ty }; 
                 playerPathRef.current = path;
             }
        }

        isPlayerMovingRef.current = true;
        setClickTarget({ x: tx, y: ty });
        startLoop();
        onAddLog(`走向 ${charName}...`);
    };

    const handleFurnitureInteract = (f: Furniture) => {
        if (editMode) return;
        if (moveTo(f.interactionPoint.x, f.interactionPoint.y)) {
             onAddLog(`走向 ${f.name}...`);
        } else {
             onAddLog(`无法接近 ${f.name}。`);
        }
    };

    useEffect(() => {
        if (editMode || !gameState.npcInDorm) return;
        if (gameState.npcPosition && getDistance(gameState.npcPosition, npcPosRef.current) > 50) {
            npcPosRef.current = gameState.npcPosition;
            setVisualNpcPos(gameState.npcPosition);
        }

        const planNextMove = () => {
            if (isNpcMovingRef.current) return;
            if (Math.random() < 0.3) return;

            let target: Point;
            if (Math.random() < 0.6 && gameState.furniture.length > 0) {
                const randomFurn = gameState.furniture[Math.floor(Math.random() * gameState.furniture.length)];
                target = randomFurn.interactionPoint;
                npcTargetNameRef.current = randomFurn.name; 
            } else {
                target = {
                    x: Math.random() * (ROOM_WIDTH - 60) + 30,
                    y: Math.random() * (ROOM_HEIGHT - 60) + 30
                };
                npcTargetNameRef.current = null;
            }
            
            if (checkLineOfSight(npcPosRef.current, target, collisionGrid)) {
                 npcPathRef.current = [target];
            } else {
                 npcPathRef.current = findPath(npcPosRef.current, target, collisionGrid);
            }
            
            if (npcPathRef.current.length > 0) {
                isNpcMovingRef.current = true;
                startLoop();
            }
        };

        const intervalId = setInterval(planNextMove, 4000 + Math.random() * 3000); 
        return () => clearInterval(intervalId);
    }, [editMode, gameState.npcInDorm, gameState.furniture, collisionGrid, startLoop, gameState.npcPosition]);

    const handleDragStart = (e: React.MouseEvent, f: Furniture) => {
        if (!editMode) return;
        e.stopPropagation(); e.preventDefault();
        setDragId(f.id);
        const rect = (e.target as Element).getBoundingClientRect();
        dragOffsetRef.current = { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
    };

    const handleResizeStart = (e: React.MouseEvent, f: Furniture) => {
        if (!editMode) return;
        e.stopPropagation();
        e.preventDefault();
        setResizeId(f.id);
        resizeStartRef.current = { x: e.clientX, y: e.clientY, width: f.width, height: f.height };
    };

    const handleGlobalMouseMove = (e: React.MouseEvent) => {
        if (!roomRef.current) return;
        
        if (resizeId) {
            const f = tempFurniture.find(i => i.id === resizeId);
            if (!f) return;
            const dx = (e.clientX - resizeStartRef.current.x) / scale;
            const startW = resizeStartRef.current.width;
            const startH = resizeStartRef.current.height;
            const ratio = startW / startH;
            let newW = startW + dx;
            newW = Math.max(MIN_FURNITURE_SIZE, Math.min(MAX_FURNITURE_SIZE, newW));
            let newH = newW / ratio;
            newW = Math.round(newW / GRID_SIZE) * GRID_SIZE;
            newH = Math.round(newH / GRID_SIZE) * GRID_SIZE;
            if (f.x + newW > ROOM_WIDTH) newW = ROOM_WIDTH - f.x;
            if (f.y + newH > ROOM_HEIGHT) newH = ROOM_HEIGHT - f.y;
            setTempFurniture(prev => prev.map(item => item.id === resizeId ? { ...item, width: newW, height: newH } : item));
            return;
        }

        if (dragId) {
            const roomRect = roomRef.current.getBoundingClientRect();
            const rawX = (e.clientX - roomRect.left) / scale - dragOffsetRef.current.x;
            const rawY = (e.clientY - roomRect.top) / scale - dragOffsetRef.current.y;
            const x = Math.round(rawX / GRID_SIZE) * GRID_SIZE;
            const y = Math.round(rawY / GRID_SIZE) * GRID_SIZE;
            const f = tempFurniture.find(i => i.id === dragId)!;
            const clampedX = Math.max(0, Math.min(ROOM_WIDTH - f.width, x));
            const clampedY = Math.max(0, Math.min(ROOM_HEIGHT - f.height, y));
            setTempFurniture(prev => prev.map(item => item.id === dragId ? { 
                ...item, 
                x: clampedX, y: clampedY,
                interactionPoint: {
                    x: clampedX + (item.interactionPoint.x - item.x),
                    y: clampedY + (item.interactionPoint.y - item.y)
                }
            } : item));
        }
    };

    const handleGlobalMouseUp = () => {
        setDragId(null);
        setResizeId(null);
    };

    useEffect(() => { return () => cancelAnimationFrame(reqRef.current); }, []);

    const activeFurniture = editMode ? tempFurniture : gameState.furniture;

    const getActiveInteraction = (): { type: 'NPC', data: Character } | { type: 'FURNITURE', data: Furniture } | null => {
        if (editMode) return null;
        
        if (gameState.npcPosition && gameState.npcInDorm) {
            const d = getDistance(gameState.npcPosition, visualPlayerPos);
            if (d < 65) { 
                 return { type: 'NPC', data: gameState.characters[gameState.npcInDorm] };
            }
        }

        const interactables = activeFurniture.filter(f => {
            const d = getDistance(f.interactionPoint, visualPlayerPos);
            return d < 40; 
        });

        if (interactables.length > 0) {
            return { type: 'FURNITURE', data: interactables[0] };
        }
        
        return null;
    };

    const activeInteraction = getActiveInteraction();

    // Styles for Heavy Industry Mode
    const headerClass = isIndustrial 
        ? "bg-[#0f172a]/95 text-[#F59E0B] border border-[#F59E0B] rounded-none"
        : "bg-white/90 text-amber-900 border border-amber-200 rounded font-serif";
    
    const btnClass = isIndustrial
        ? "bg-[#1e293b] hover:bg-[#334155] border border-[#F59E0B]/60 text-[#F59E0B] rounded-none font-semibold"
        : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded font-bold";

    const editBtnClass = isIndustrial
        ? "bg-[#0f172a] hover:bg-[#1e293b] border border-[#34d399] text-[#34d399] rounded-none font-semibold"
        : "bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-200 rounded font-bold";

    const floorColor = isIndustrial ? '#1e293b' : '#FEF3C7';
    const floorBorder = isIndustrial ? '1px solid #334155' : '1px solid #FDE68A';
    const bgContainer = isIndustrial ? 'bg-[#0f172a]' : 'bg-[#FFFBEB]';

    return (
        <div className={`w-full h-full flex flex-col overflow-hidden relative group ${bgContainer}`}>
            
            {/* Background Container */}
            <div className={`absolute inset-0 pointer-events-none z-0 ${isIndustrial ? 'bg-[#0f172a]' : 'bg-amber-50/50'}`}></div>

            {/* FLOATING HEADER BAR */}
            <div className="absolute top-0 left-0 right-0 h-12 px-4 flex items-center justify-between z-30 pointer-events-none">
                <div className={`flex flex-col pointer-events-auto px-3 py-1 shadow-md backdrop-blur ${headerClass}`}>
                     <h2 className="font-bold text-sm tracking-widest flex items-center gap-2">
                        <span className={`w-1.5 h-1.5 ${isIndustrial ? 'rotate-45 bg-[#F59E0B]' : 'rounded-full animate-pulse bg-amber-500'}`}></span>
                        {isCleanUi ? '私人休息室 101' : isRetro ? 'PRIVATE_SECTOR_101' : '私人休息室 101'}
                     </h2>
                </div>

                <div className="flex gap-2 pointer-events-auto">
                     {!editMode ? (
                        <>
                            <button 
                                onClick={onLeave}
                                className={`px-3 py-1.5 transition-all text-xs shadow-md tracking-wide ${btnClass}`}
                            >
                                返回地图
                            </button>
                            <button 
                                onClick={() => { setEditMode(true); setTempFurniture(gameState.furniture); }}
                                className={`px-3 py-1.5 transition-all text-xs shadow-md tracking-wide ${editBtnClass}`}
                            >
                                装修模式
                            </button>
                        </>
                    ) : (
                        <div className="flex gap-2 animate-in slide-in-from-top-2">
                            <button 
                                onClick={() => { onUpdateFurniture(tempFurniture); setEditMode(false); }}
                                className={`px-4 py-1.5 text-xs font-bold shadow-lg ${isIndustrial ? 'bg-[#34d399] text-[#0f172a] hover:bg-[#10b981] rounded-none' : 'bg-emerald-600 hover:bg-emerald-500 text-white rounded'}`}
                            >
                                {isIndustrial ? '保存' : '保存更改'}
                            </button>
                            <button 
                                onClick={() => { setEditMode(false); }}
                                className={`px-4 py-1.5 text-xs font-bold shadow-lg ${isIndustrial ? 'bg-[#334155] text-white hover:bg-[#475569] rounded-none' : 'bg-slate-700 hover:bg-slate-600 text-white rounded'}`}
                            >
                                取消
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* MAIN CONTENT: ROOM MAP CONTAINER */}
            <div ref={containerRef} className="flex-1 relative flex items-center justify-center overflow-hidden z-10 min-h-0">
                <div className="relative shrink-0 transition-transform duration-300 origin-center shadow-2xl"
                    style={{ 
                        width: ROOM_WIDTH, 
                        height: ROOM_HEIGHT,
                        transform: `scale(${scale})`,
                        boxShadow: isIndustrial ? '0 0 40px rgba(245, 158, 11, 0.08)' : '0 0 50px rgba(251, 191, 36, 0.2)'
                    }}
                >
                    <div 
                        ref={roomRef}
                        className={`relative cursor-pointer overflow-hidden w-full h-full border-[8px] ${isIndustrial ? 'border-[#334155]' : 'border-[#FEF3C7]'}`}
                        style={{ 
                            backgroundColor: floorColor,
                            outline: floorBorder,
                        }}
                        onClick={handleMapClick}
                        onMouseMove={handleGlobalMouseMove}
                        onMouseUp={handleGlobalMouseUp}
                        onMouseLeave={handleGlobalMouseUp}
                    >
                        {/* FLOOR TEXTURE */}
                        <div className={`absolute inset-4 opacity-100 z-0 ${isIndustrial ? 'bg-[#161e2b] border border-[#334155]' : 'bg-[#FFFBEB] border border-amber-200'}`}>
                             {/* Carpet Area */}
                             <div className={`absolute top-[20%] left-[20%] right-[20%] bottom-[20%] pointer-events-none ${isIndustrial ? 'bg-[#1e293b]/75 border border-dashed border-[#475569]' : 'rounded-xl bg-[#FDE68A]/40'}`}></div>
                        </div>

                        {/* DECORATIVE ELEMENTS */}
                        {!isIndustrial && <div className="absolute top-0 right-20 w-32 h-64 bg-white/40 transform -skew-x-12 pointer-events-none z-0 mix-blend-soft-light"></div>}
                        
                        {isIndustrial && (
                            <div className="absolute inset-0 pointer-events-none opacity-10 bg-[linear-gradient(#F59E0B_1px,transparent_1px),linear-gradient(90deg,#F59E0B_1px,transparent_1px)] bg-[length:50px_50px]"></div>
                        )}

                        {editMode && (
                            <div className="absolute inset-0 pointer-events-none z-0 opacity-15"
                                style={{ 
                                    backgroundImage: `linear-gradient(${isIndustrial ? '#34d399' : '#d97706'} 1px, transparent 1px), linear-gradient(90deg, ${isIndustrial ? '#34d399' : '#d97706'} 1px, transparent 1px)`,
                                    backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`
                                }} 
                            />
                        )}

                        {clickTarget && !editMode && (
                            <div className={`absolute w-6 h-6 border-2 rounded-full animate-ping pointer-events-none z-0 ${isIndustrial ? 'border-[#F59E0B]' : 'border-amber-500'}`}
                                 style={{ left: clickTarget.x - 12, top: clickTarget.y - 12 }} />
                        )}

                        {activeFurniture.map(item => (
                            <Entity 
                                key={item.id}
                                x={item.x} y={item.y}
                                width={item.width} height={item.height}
                                onClick={(e) => { e.stopPropagation(); handleFurnitureInteract(item); }}
                                onMouseDown={(e) => handleDragStart(e, item)}
                                onResizeStart={(e) => handleResizeStart(e, item)}
                                showBorder={editMode}
                                className={`flex flex-col items-center justify-center group transition-transform ${editMode ? 'cursor-grab active:cursor-grabbing hover:scale-105' : 'hover:scale-[1.01]'}`}
                            >
                                <div className="text-5xl filter drop-shadow-sm relative z-10 transition-transform origin-center select-none pointer-events-none flex items-center justify-center"
                                    style={{ 
                                        transform: editMode && dragId === item.id ? 'scale(1.1) rotate(-2deg)' : 'none',
                                        fontSize: Math.min(item.width, item.height) * 0.8 
                                    }}
                                >
                                    {item.emoji}
                                </div>
                                <div className={`absolute bottom-3 w-3/4 h-2 rounded-[100%] z-0 pointer-events-none blur-[1px] ${isIndustrial ? 'bg-black/50' : 'bg-amber-900/10'}`} />
                                
                                {/* Furniture Label */}
                                <div className={`absolute -top-6 pointer-events-none transition-opacity duration-200 z-50 whitespace-nowrap
                                    ${editMode || dragId === item.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}
                                `}>
                                    <span className={`px-2 py-1 text-[10px] font-bold shadow-sm ${isIndustrial ? 'rounded-none bg-[#0f172a] text-[#F8FAFC] border border-[#F59E0B]/60' : 'rounded bg-white text-slate-800 border border-slate-200'}`}>
                                        {item.name} {editMode && <span className="text-[8px] opacity-60">({item.width}x{item.height})</span>}
                                    </span>
                                </div>
                            </Entity>
                        ))}

                        {!editMode && (
                            <Entity
                                x={visualPlayerPos.x - 16}
                                y={visualPlayerPos.y - 16}
                                width={32} height={32}
                                zIndexOffset={10}
                                className="pointer-events-none"
                            >
                                <div className={`w-8 h-8 rounded-full border-2 border-white shadow-xl flex items-center justify-center
                                    transition-transform duration-200 relative group ${isIndustrial ? 'bg-[#F59E0B] border-[#F59E0B] shadow-[0_0_10px_rgba(245,158,11,0.5)]' : 'bg-slate-800'}`}
                                    style={{ transform: playerFacingRef.current === 'left' ? 'scaleX(-1)' : 'none' }}
                                >
                                    <div className="w-full h-full rounded-full border border-slate-600/50 flex items-center justify-center overflow-hidden bg-slate-900">
                                         <span className="text-[10px] text-white font-bold relative z-10 scale-90">你</span>
                                    </div>
                                    <div className="absolute -bottom-1 w-6 h-1.5 bg-black/20 rounded-full blur-[1px]" />
                                </div>
                            </Entity>
                        )}

                        {!editMode && gameState.npcPosition && gameState.npcInDorm && (
                            <Entity
                                x={visualNpcPos.x - 20} 
                                y={visualNpcPos.y - 20} 
                                width={40} height={40}
                                zIndexOffset={10}
                                className="cursor-pointer hover:scale-105 transition-transform"
                                onClick={handleNpcClick}
                            >
                                <div className={`w-10 h-10 rounded-full border-2 border-white shadow-xl flex items-center justify-center transition-transform duration-200
                                        ${gameState.characters[gameState.npcInDorm].themeColor}`}
                                        style={{ transform: npcFacingRef.current === 'left' ? 'scaleX(-1)' : 'none' }}
                                >
                                    <span className="text-white text-base font-bold drop-shadow-sm">{gameState.characters[gameState.npcInDorm].name[0]}</span>
                                </div>
                                <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-8 h-2 bg-black/20 rounded-full blur-[1px]" />
                            </Entity>
                        )}
                    </div>
                </div>
            </div>

            {/* BOTTOM COMMAND DECK (Floating Overlay) */}
            {activeInteraction && !editMode && (
                <div className={`absolute bottom-6 left-1/2 -translate-x-1/2 w-auto min-w-[320px] backdrop-blur-md z-40 p-4 shadow-2xl animate-in slide-in-from-bottom-4 flex flex-col gap-3 transition-all duration-300 ${isIndustrial ? 'bg-[#0f172a]/95 border-2 border-[#F59E0B] rounded-none' : 'bg-white/95 border border-amber-200 rounded-xl'}`}>
                     <div className={`flex justify-between items-center border-b pb-2 ${isIndustrial ? 'border-[#334155]' : 'border-amber-100'}`}>
                        <div className={`font-bold text-lg flex items-center gap-2 ${isIndustrial ? 'text-[#F8FAFC]' : 'text-amber-900 font-serif'}`}>
                           {activeInteraction.type === 'NPC' ? (activeInteraction.data as Character).name : (activeInteraction.data as Furniture).name}
                        </div>
                        <span className={`text-[10px] tracking-widest border px-1.5 py-0.5 ${isIndustrial ? 'rounded-none text-[#F59E0B] border-[#F59E0B]/70 bg-[#1e293b]' : 'rounded font-mono uppercase text-amber-600 border-amber-200'}`}>
                          {isCleanUi ? '交互对象' : '交互对象 (INTERACTIVE)'}
                        </span>
                     </div>
                     
                     <div className="flex gap-2 justify-center flex-wrap">
                         {activeInteraction.type === 'NPC' ? (
                             // NPC Actions
                             LOCATIONS.find(l => l.id === LocationId.DORM)?.actions
                                .filter(a => ['talk_to_samuel', 'observe_samuel'].includes(a.id))
                                .map(action => (
                                    <button key={action.id} onClick={() => onAction(action)} className={`px-4 py-2 transition-all text-xs font-bold shadow-sm whitespace-nowrap active:scale-95 ${isIndustrial ? 'bg-[#1e293b] hover:bg-[#334155] border border-[#22d3ee]/70 text-[#22d3ee] rounded-none' : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-lg'}`}>
                                        {action.label}
                                    </button>
                                ))
                         ) : (
                             // Furniture Actions
                             LOCATIONS.find(l => l.id === LocationId.DORM)?.actions
                                .filter(a => (activeInteraction.data as Furniture).actionIds.includes(a.id))
                                .map(action => (
                                    <button 
                                        key={action.id} 
                                        onClick={() => onAction(action)}
                                        className={`px-4 py-2 transition-all text-xs font-bold shadow-sm flex items-center gap-2 whitespace-nowrap group active:scale-95 ${isIndustrial ? 'bg-[#1e293b] hover:bg-[#243244] border border-[#475569] hover:border-[#F59E0B] text-[#E2E8F0] hover:text-[#F59E0B] rounded-none' : 'bg-slate-50 hover:bg-white hover:text-cyan-700 text-slate-700 border border-slate-200 hover:border-cyan-200 rounded-lg'}`}
                                    >
                                        <span>{action.label}</span>
                                        <span className={`text-[10px] font-mono ${isIndustrial ? 'text-[#F59E0B]' : 'text-slate-400 group-hover:text-cyan-500'}`}>-{action.staminaCost}</span>
                                    </button>
                                ))
                         )}
                     </div>
                </div>
            )}
            
            {editMode && (
                <div className="absolute bottom-6 left-0 right-0 text-center pointer-events-none">
                    <span className={`text-xs px-3 py-1.5 backdrop-blur border shadow-lg ${isIndustrial ? 'bg-[#0f172a]/90 text-[#34d399] border-[#34d399] rounded-none' : 'bg-black/70 text-white border-white/20 rounded-full'}`}>
                        {isCleanUi ? '拖拽移动 · 边缘缩放' : isRetro ? '拖拽移动 // 边缘缩放' : '拖拽移动 · 边缘缩放'}
                    </span>
                </div>
            )}
        </div>
    );
};
