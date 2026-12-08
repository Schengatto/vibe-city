function genSpCity() {
  spCityBuildLand();
  spCityBuildSeaDistance();
  spCityBuildGraph();
  pickDistricts();
  bakeRoads();
  bakeSidewalksAndBlocks();
  spCityBakeVerge();
  carveAlleys();
}
