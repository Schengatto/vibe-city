const DIGEST_BUILDING_FIELDS = ['x0', 'y0', 'x1', 'y1', 'h', 'district', 'kind', 'face'];

function computeWorldDigest() {
  let digest = 0;
  const fold = value => { digest = (digest * 31 + Math.round(value * 100)) | 0; };
  const foldFields = (item, fields) => { for (const field of fields) fold(item[field]); };
  for (let i = 0; i < grid.length; i++) fold(grid[i]);
  for (const node of nodes) foldFields(node, ['x', 'y']);
  for (const edge of edges) foldFields(edge, ['a', 'b', 'cx', 'cy']);
  for (const building of bldgs) foldFields(building, DIGEST_BUILDING_FIELDS);
  for (const landmark of landmarks) { foldFields(landmark, ['x0', 'y0']); fold(landmark.type.charCodeAt(0)); }
  for (const deco of roadDeco) foldFields(deco, ['x', 'y']);
  for (const crosswalk of crosswalks) foldFields(crosswalk, ['x', 'y']);
  return digest;
}
