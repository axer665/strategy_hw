// Базовый класс здания
class Building {
    constructor(position, type) {
        this.id = Math.random().toString(36).substr(2, 9);
        this.position = position;
        this.type = type;
        this.level = 1;
        this.storage = {};
        this.workers = [];
    }

    addResource(type, amount) {
        const cap = this.getStorageCapacity(type);
        if (cap <= 0) {
            if (!this.storage[type]) this.storage[type] = 0;
            this.storage[type] += amount;
            return amount;
        }
        const cur = this.getResourceAmount(type);
        const add = Math.max(0, Math.min(Math.floor(amount), cap - cur));
        if (add <= 0) return 0;
        if (!this.storage[type]) this.storage[type] = 0;
        this.storage[type] += add;
        return add;
    }

    takeResource(type, amount) {
        if (!this.storage[type] || this.storage[type] < amount) return 0;
        this.storage[type] -= amount;
        return amount;
    }

    getResourceAmount(type) {
        return this.storage[type] || 0;
    }

    isStorageFull(type) {
        return this.getResourceAmount(type) >= this.getStorageCapacity(type);
    }

    getStorageCapacity(type) {
        return 0;
    }

    getUsedStorage() {
        return Object.values(this.storage).reduce((sum, val) => sum + val, 0);
    }

    getFreeStorage() {
        return this.getStorageCapacity() - this.getUsedStorage();
    }

    getStoragePercentage() {
        const capacity = this.getStorageCapacity();
        return capacity > 0 ? (this.getUsedStorage() / capacity) * 100 : 0;
    }
}
