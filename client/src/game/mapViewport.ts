import type { Position } from '@pixelhub/shared';

export const MAP_ZOOM = 2;

interface Size {
  readonly width: number;
  readonly height: number;
}

/** Logical canvas size at the office's pixel scale, zooming in to fill larger views. */
export function fitMapViewport(screen: Size, world: Size): Size {
  const zoom = Math.max(MAP_ZOOM, screen.width / world.width, screen.height / world.height);
  return {
    width: Math.max(1, Math.min(world.width, Math.ceil(screen.width / zoom))),
    height: Math.max(1, Math.min(world.height, Math.ceil(screen.height / zoom))),
  };
}

export function followMapPoint(view: Size, world: Size, focus: Position): Position {
  return {
    x: Math.max(0, Math.min(world.width - view.width, Math.round(focus.x - view.width / 2))),
    y: Math.max(0, Math.min(world.height - view.height, Math.round(focus.y - view.height / 2))),
  };
}
