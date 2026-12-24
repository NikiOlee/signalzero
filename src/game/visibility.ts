export interface VisibilityController {
  fovScale: number;
  lodScale: number;
  isSphereVisible: (x: number, y: number, z: number, r: number) => boolean;
}
