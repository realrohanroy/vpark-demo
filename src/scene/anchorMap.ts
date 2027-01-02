/** HTML labels (drawn by ui/SceneLabels) that follow a point in the 3D scene: a block's id, or 'flat'. Kept apart from
 * anchors.ts so the interface does not pull in three.js. */
export const anchors = new Map<string, HTMLElement>();
