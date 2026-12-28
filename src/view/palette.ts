import * as THREE from 'three';

/**
 * Bike and helmet colours, by the letter used in the level data. Each one has its own symbol, and the
 * four differ in brightness as well as hue so that they stay apart for colour-blind players.
 */
export interface BikePaint { name: string; hex: number; symbol: 'star' | 'dot' | 'square' | 'clover' }

export const PAINTS: readonly BikePaint[] = [
  { name: 'đỏ', hex: 0xe5281f, symbol: 'star' },
  { name: 'xanh dương', hex: 0x1c7bea, symbol: 'dot' },
  { name: 'vàng', hex: 0xffd012, symbol: 'square' },
  { name: 'xanh lá', hex: 0x12904a, symbol: 'clover' },
];

export const paint = (color: number): BikePaint => PAINTS[color % PAINTS.length]!;
export const paintColor = (color: number): THREE.Color => new THREE.Color().setHex(paint(color).hex, THREE.SRGBColorSpace);
export const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
