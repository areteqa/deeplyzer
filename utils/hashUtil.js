
const crypto = require("crypto");
const fs = require("fs");

class HashUtil {

    static hash(content) {
        return crypto
            .createHash("sha256")
            .update(content, "utf8")
            .digest("hex");
    }

    static hashFile(filePath) {
        const content = fs.readFileSync(filePath);
        return crypto
            .createHash("sha256")
            .update(content)
            .digest("hex");
    }

    static async hashFileAsync(filePath) {
        const hash = crypto.createHash("sha256");
        const stream = fs.createReadStream(filePath);

        for await (const chunk of stream) {
            hash.update(chunk);
        }

        return hash.digest("hex");
    }
}

module.exports = HashUtil;
