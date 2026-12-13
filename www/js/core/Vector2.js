// Класс вектора для позиций
class Vector2 {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }

    distanceTo(other) {
        return Math.sqrt((this.x - other.x) ** 2 + (this.y - other.y) ** 2);
    }

    moveTowards(target, speed, deltaTime) {
        let terrainMul = 1;
        if (typeof getNavMovementSpeedMultiplier === 'function') {
            terrainMul = getNavMovementSpeedMultiplier(this.x, this.y);
            if (!Number.isFinite(terrainMul) || terrainMul <= 0) terrainMul = 1;
        }
        speed = speed * terrainMul;
        const direction = new Vector2(target.x - this.x, target.y - this.y);
        const distance = Math.sqrt(direction.x ** 2 + direction.y ** 2);

        if (distance <= speed * deltaTime / 1000) {
            this.x = target.x;
            this.y = target.y;
            return true;
        }

        this.x += (direction.x / distance) * speed * deltaTime / 1000;
        this.y += (direction.y / distance) * speed * deltaTime / 1000;
        return false;
    }
}
