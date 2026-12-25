// The way from one tile to another, for workers and pets.
(() => {
  const { T } = globalThis.FolkArt;

  // Shortest path on walkable tiles (breadth first; worlds are small). The goal may be a blocked tile, such as a bench.
  function findPath(map, from, to) {
    const key = (x, y) => y * map.W + x;
    const prev = new Map([[key(from[0], from[1]), null]]);
    const queue = [from];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (x === to[0] && y === to[1]) {
        const path = [];
        for (let k = key(x, y); k !== null; k = prev.get(k)) path.unshift([k % map.W, Math.floor(k / map.W)]);
        return path.slice(1);
      }
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const k = key(nx, ny);
        if (prev.has(k) || nx < 0 || ny < 0 || nx >= map.W || ny >= map.H) continue;
        if (!map.walkable(nx, ny) && !(nx === to[0] && ny === to[1])) continue;
        prev.set(k, key(x, y));
        queue.push([nx, ny]);
      }
    }
    return [to]; // no way through: walk straight there
  }

  // Across the open one goes straight: leaves out the steps between two tiles that see each other over outside tiles.
  function straighten(map, from, path) {
    const open = (x, y) => map.at(x, y)?.type === 'outside' && !map.at(x, y).blocked;
    const sees = ([ax, ay], [bx, by]) => {
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
      for (let i = 1; i < n; i++) {
        const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
        if (!open(Math.floor(x + 0.2), Math.round(y)) || !open(Math.ceil(x - 0.2), Math.round(y))) return false;
      }
      return true;
    };
    const all = [from, ...path], out = [];
    for (let i = 0; i < all.length - 1;) {
      let j = i + 1;
      if (open(...all[j]) || open(...all[i])) for (let k = all.length - 1; k > j; k--) if (sees(all[i], all[k])) { j = k; break; }
      out.push(all[j]); i = j;
    }
    return out;
  }

  // A worker's feet stand at the lower middle of its tile.
  const feet = ([tx, ty]) => ({ x: tx * T + T / 2, y: ty * T + T - 3 });

  globalThis.FolkPaths = { findPath, straighten, feet };
})();
