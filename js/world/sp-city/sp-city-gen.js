function genSpCity() {
  spCityBuildLand();
  spCityBuildSeaDistance();
  spCityBuildBeachDistance();
  spCityBuildGraph();
  pickDistricts();
  bakeRoads();
  bakeSidewalksAndBlocks();
  spCityBakeVerge();
  spCityBakeGolf();
  spCityBuildVillaLots();
  carveAlleys();
}
