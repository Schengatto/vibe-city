function bucketItemsInView(buckets, items, reach = 0) {
  return bucketQueryRect(buckets, camX - reach, camY - reach, camX + vw + reach, camY + vh + reach).map(index => items[index]);
}
function edgesInView(pad) {
  return bucketItemsInView(worldEdgeBuckets, edges, Math.max(0, pad - HALF_ROAD)).filter(e => edgeVisible(e, pad));
}
