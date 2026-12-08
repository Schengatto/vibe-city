function genSpCity() {
  spCityBuildLand();
  spCityBuildSeaDistance();
  spCityBuildBeachDistance();
  spCityBuildGraph();
  pickDistricts();
  bakeRoads();
  bakeSidewalksAndBlocks();
  spCityBakeVerge();
  carveAlleys();
}
