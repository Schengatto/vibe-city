'use strict';

const { publicArenaConfig } = require('./public-arena');

const rooms = new Map();
const PUBLIC_ARENA = publicArenaConfig(process.env);
const queue = [];

module.exports = { rooms, PUBLIC_ARENA, queue };
