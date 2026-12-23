import { createRequire as __sbCreateRequire } from 'node:module'; const require = __sbCreateRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/pngjs/lib/chunkstream.js
var require_chunkstream = __commonJS({
  "node_modules/pngjs/lib/chunkstream.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var Stream = __require("stream");
    var ChunkStream = module.exports = function() {
      Stream.call(this);
      this._buffers = [];
      this._buffered = 0;
      this._reads = [];
      this._paused = false;
      this._encoding = "utf8";
      this.writable = true;
    };
    util.inherits(ChunkStream, Stream);
    ChunkStream.prototype.read = function(length, callback) {
      this._reads.push({
        length: Math.abs(length),
        // if length < 0 then at most this length
        allowLess: length < 0,
        func: callback
      });
      process.nextTick(
        function() {
          this._process();
          if (this._paused && this._reads && this._reads.length > 0) {
            this._paused = false;
            this.emit("drain");
          }
        }.bind(this)
      );
    };
    ChunkStream.prototype.write = function(data, encoding) {
      if (!this.writable) {
        this.emit("error", new Error("Stream not writable"));
        return false;
      }
      let dataBuffer;
      if (Buffer.isBuffer(data)) {
        dataBuffer = data;
      } else {
        dataBuffer = Buffer.from(data, encoding || this._encoding);
      }
      this._buffers.push(dataBuffer);
      this._buffered += dataBuffer.length;
      this._process();
      if (this._reads && this._reads.length === 0) {
        this._paused = true;
      }
      return this.writable && !this._paused;
    };
    ChunkStream.prototype.end = function(data, encoding) {
      if (data) {
        this.write(data, encoding);
      }
      this.writable = false;
      if (!this._buffers) {
        return;
      }
      if (this._buffers.length === 0) {
        this._end();
      } else {
        this._buffers.push(null);
        this._process();
      }
    };
    ChunkStream.prototype.destroySoon = ChunkStream.prototype.end;
    ChunkStream.prototype._end = function() {
      if (this._reads.length > 0) {
        this.emit("error", new Error("Unexpected end of input"));
      }
      this.destroy();
    };
    ChunkStream.prototype.destroy = function() {
      if (!this._buffers) {
        return;
      }
      this.writable = false;
      this._reads = null;
      this._buffers = null;
      this.emit("close");
    };
    ChunkStream.prototype._processReadAllowingLess = function(read) {
      this._reads.shift();
      let smallerBuf = this._buffers[0];
      if (smallerBuf.length > read.length) {
        this._buffered -= read.length;
        this._buffers[0] = smallerBuf.slice(read.length);
        read.func.call(this, smallerBuf.slice(0, read.length));
      } else {
        this._buffered -= smallerBuf.length;
        this._buffers.shift();
        read.func.call(this, smallerBuf);
      }
    };
    ChunkStream.prototype._processRead = function(read) {
      this._reads.shift();
      let pos = 0;
      let count = 0;
      let data = Buffer.alloc(read.length);
      while (pos < read.length) {
        let buf = this._buffers[count++];
        let len = Math.min(buf.length, read.length - pos);
        buf.copy(data, pos, 0, len);
        pos += len;
        if (len !== buf.length) {
          this._buffers[--count] = buf.slice(len);
        }
      }
      if (count > 0) {
        this._buffers.splice(0, count);
      }
      this._buffered -= read.length;
      read.func.call(this, data);
    };
    ChunkStream.prototype._process = function() {
      try {
        while (this._buffered > 0 && this._reads && this._reads.length > 0) {
          let read = this._reads[0];
          if (read.allowLess) {
            this._processReadAllowingLess(read);
          } else if (this._buffered >= read.length) {
            this._processRead(read);
          } else {
            break;
          }
        }
        if (this._buffers && !this.writable) {
          this._end();
        }
      } catch (ex) {
        this.emit("error", ex);
      }
    };
  }
});

// node_modules/pngjs/lib/interlace.js
var require_interlace = __commonJS({
  "node_modules/pngjs/lib/interlace.js"(exports) {
    "use strict";
    var imagePasses = [
      {
        // pass 1 - 1px
        x: [0],
        y: [0]
      },
      {
        // pass 2 - 1px
        x: [4],
        y: [0]
      },
      {
        // pass 3 - 2px
        x: [0, 4],
        y: [4]
      },
      {
        // pass 4 - 4px
        x: [2, 6],
        y: [0, 4]
      },
      {
        // pass 5 - 8px
        x: [0, 2, 4, 6],
        y: [2, 6]
      },
      {
        // pass 6 - 16px
        x: [1, 3, 5, 7],
        y: [0, 2, 4, 6]
      },
      {
        // pass 7 - 32px
        x: [0, 1, 2, 3, 4, 5, 6, 7],
        y: [1, 3, 5, 7]
      }
    ];
    exports.getImagePasses = function(width, height) {
      let images = [];
      let xLeftOver = width % 8;
      let yLeftOver = height % 8;
      let xRepeats = (width - xLeftOver) / 8;
      let yRepeats = (height - yLeftOver) / 8;
      for (let i = 0; i < imagePasses.length; i++) {
        let pass = imagePasses[i];
        let passWidth = xRepeats * pass.x.length;
        let passHeight = yRepeats * pass.y.length;
        for (let j = 0; j < pass.x.length; j++) {
          if (pass.x[j] < xLeftOver) {
            passWidth++;
          } else {
            break;
          }
        }
        for (let j = 0; j < pass.y.length; j++) {
          if (pass.y[j] < yLeftOver) {
            passHeight++;
          } else {
            break;
          }
        }
        if (passWidth > 0 && passHeight > 0) {
          images.push({ width: passWidth, height: passHeight, index: i });
        }
      }
      return images;
    };
    exports.getInterlaceIterator = function(width) {
      return function(x, y, pass) {
        let outerXLeftOver = x % imagePasses[pass].x.length;
        let outerX = (x - outerXLeftOver) / imagePasses[pass].x.length * 8 + imagePasses[pass].x[outerXLeftOver];
        let outerYLeftOver = y % imagePasses[pass].y.length;
        let outerY = (y - outerYLeftOver) / imagePasses[pass].y.length * 8 + imagePasses[pass].y[outerYLeftOver];
        return outerX * 4 + outerY * width * 4;
      };
    };
  }
});

// node_modules/pngjs/lib/paeth-predictor.js
var require_paeth_predictor = __commonJS({
  "node_modules/pngjs/lib/paeth-predictor.js"(exports, module) {
    "use strict";
    module.exports = function paethPredictor(left, above, upLeft) {
      let paeth = left + above - upLeft;
      let pLeft = Math.abs(paeth - left);
      let pAbove = Math.abs(paeth - above);
      let pUpLeft = Math.abs(paeth - upLeft);
      if (pLeft <= pAbove && pLeft <= pUpLeft) {
        return left;
      }
      if (pAbove <= pUpLeft) {
        return above;
      }
      return upLeft;
    };
  }
});

// node_modules/pngjs/lib/filter-parse.js
var require_filter_parse = __commonJS({
  "node_modules/pngjs/lib/filter-parse.js"(exports, module) {
    "use strict";
    var interlaceUtils = require_interlace();
    var paethPredictor = require_paeth_predictor();
    function getByteWidth(width, bpp, depth) {
      let byteWidth = width * bpp;
      if (depth !== 8) {
        byteWidth = Math.ceil(byteWidth / (8 / depth));
      }
      return byteWidth;
    }
    var Filter = module.exports = function(bitmapInfo, dependencies) {
      let width = bitmapInfo.width;
      let height = bitmapInfo.height;
      let interlace = bitmapInfo.interlace;
      let bpp = bitmapInfo.bpp;
      let depth = bitmapInfo.depth;
      this.read = dependencies.read;
      this.write = dependencies.write;
      this.complete = dependencies.complete;
      this._imageIndex = 0;
      this._images = [];
      if (interlace) {
        let passes = interlaceUtils.getImagePasses(width, height);
        for (let i = 0; i < passes.length; i++) {
          this._images.push({
            byteWidth: getByteWidth(passes[i].width, bpp, depth),
            height: passes[i].height,
            lineIndex: 0
          });
        }
      } else {
        this._images.push({
          byteWidth: getByteWidth(width, bpp, depth),
          height,
          lineIndex: 0
        });
      }
      if (depth === 8) {
        this._xComparison = bpp;
      } else if (depth === 16) {
        this._xComparison = bpp * 2;
      } else {
        this._xComparison = 1;
      }
    };
    Filter.prototype.start = function() {
      this.read(
        this._images[this._imageIndex].byteWidth + 1,
        this._reverseFilterLine.bind(this)
      );
    };
    Filter.prototype._unFilterType1 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f1Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        unfilteredLine[x] = rawByte + f1Left;
      }
    };
    Filter.prototype._unFilterType2 = function(rawData, unfilteredLine, byteWidth) {
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f2Up = lastLine ? lastLine[x] : 0;
        unfilteredLine[x] = rawByte + f2Up;
      }
    };
    Filter.prototype._unFilterType3 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f3Up = lastLine ? lastLine[x] : 0;
        let f3Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        let f3Add = Math.floor((f3Left + f3Up) / 2);
        unfilteredLine[x] = rawByte + f3Add;
      }
    };
    Filter.prototype._unFilterType4 = function(rawData, unfilteredLine, byteWidth) {
      let xComparison = this._xComparison;
      let xBiggerThan = xComparison - 1;
      let lastLine = this._lastLine;
      for (let x = 0; x < byteWidth; x++) {
        let rawByte = rawData[1 + x];
        let f4Up = lastLine ? lastLine[x] : 0;
        let f4Left = x > xBiggerThan ? unfilteredLine[x - xComparison] : 0;
        let f4UpLeft = x > xBiggerThan && lastLine ? lastLine[x - xComparison] : 0;
        let f4Add = paethPredictor(f4Left, f4Up, f4UpLeft);
        unfilteredLine[x] = rawByte + f4Add;
      }
    };
    Filter.prototype._reverseFilterLine = function(rawData) {
      let filter = rawData[0];
      let unfilteredLine;
      let currentImage = this._images[this._imageIndex];
      let byteWidth = currentImage.byteWidth;
      if (filter === 0) {
        unfilteredLine = rawData.slice(1, byteWidth + 1);
      } else {
        unfilteredLine = Buffer.alloc(byteWidth);
        switch (filter) {
          case 1:
            this._unFilterType1(rawData, unfilteredLine, byteWidth);
            break;
          case 2:
            this._unFilterType2(rawData, unfilteredLine, byteWidth);
            break;
          case 3:
            this._unFilterType3(rawData, unfilteredLine, byteWidth);
            break;
          case 4:
            this._unFilterType4(rawData, unfilteredLine, byteWidth);
            break;
          default:
            throw new Error("Unrecognised filter type - " + filter);
        }
      }
      this.write(unfilteredLine);
      currentImage.lineIndex++;
      if (currentImage.lineIndex >= currentImage.height) {
        this._lastLine = null;
        this._imageIndex++;
        currentImage = this._images[this._imageIndex];
      } else {
        this._lastLine = unfilteredLine;
      }
      if (currentImage) {
        this.read(currentImage.byteWidth + 1, this._reverseFilterLine.bind(this));
      } else {
        this._lastLine = null;
        this.complete();
      }
    };
  }
});

// node_modules/pngjs/lib/filter-parse-async.js
var require_filter_parse_async = __commonJS({
  "node_modules/pngjs/lib/filter-parse-async.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var ChunkStream = require_chunkstream();
    var Filter = require_filter_parse();
    var FilterAsync = module.exports = function(bitmapInfo) {
      ChunkStream.call(this);
      let buffers = [];
      let that = this;
      this._filter = new Filter(bitmapInfo, {
        read: this.read.bind(this),
        write: function(buffer) {
          buffers.push(buffer);
        },
        complete: function() {
          that.emit("complete", Buffer.concat(buffers));
        }
      });
      this._filter.start();
    };
    util.inherits(FilterAsync, ChunkStream);
  }
});

// node_modules/pngjs/lib/constants.js
var require_constants = __commonJS({
  "node_modules/pngjs/lib/constants.js"(exports, module) {
    "use strict";
    module.exports = {
      PNG_SIGNATURE: [137, 80, 78, 71, 13, 10, 26, 10],
      TYPE_IHDR: 1229472850,
      TYPE_IEND: 1229278788,
      TYPE_IDAT: 1229209940,
      TYPE_PLTE: 1347179589,
      TYPE_tRNS: 1951551059,
      // eslint-disable-line camelcase
      TYPE_gAMA: 1732332865,
      // eslint-disable-line camelcase
      // color-type bits
      COLORTYPE_GRAYSCALE: 0,
      COLORTYPE_PALETTE: 1,
      COLORTYPE_COLOR: 2,
      COLORTYPE_ALPHA: 4,
      // e.g. grayscale and alpha
      // color-type combinations
      COLORTYPE_PALETTE_COLOR: 3,
      COLORTYPE_COLOR_ALPHA: 6,
      COLORTYPE_TO_BPP_MAP: {
        0: 1,
        2: 3,
        3: 1,
        4: 2,
        6: 4
      },
      GAMMA_DIVISION: 1e5
    };
  }
});

// node_modules/pngjs/lib/crc.js
var require_crc = __commonJS({
  "node_modules/pngjs/lib/crc.js"(exports, module) {
    "use strict";
    var crcTable = [];
    (function() {
      for (let i = 0; i < 256; i++) {
        let currentCrc = i;
        for (let j = 0; j < 8; j++) {
          if (currentCrc & 1) {
            currentCrc = 3988292384 ^ currentCrc >>> 1;
          } else {
            currentCrc = currentCrc >>> 1;
          }
        }
        crcTable[i] = currentCrc;
      }
    })();
    var CrcCalculator = module.exports = function() {
      this._crc = -1;
    };
    CrcCalculator.prototype.write = function(data) {
      for (let i = 0; i < data.length; i++) {
        this._crc = crcTable[(this._crc ^ data[i]) & 255] ^ this._crc >>> 8;
      }
      return true;
    };
    CrcCalculator.prototype.crc32 = function() {
      return this._crc ^ -1;
    };
    CrcCalculator.crc32 = function(buf) {
      let crc = -1;
      for (let i = 0; i < buf.length; i++) {
        crc = crcTable[(crc ^ buf[i]) & 255] ^ crc >>> 8;
      }
      return crc ^ -1;
    };
  }
});

// node_modules/pngjs/lib/parser.js
var require_parser = __commonJS({
  "node_modules/pngjs/lib/parser.js"(exports, module) {
    "use strict";
    var constants = require_constants();
    var CrcCalculator = require_crc();
    var Parser = module.exports = function(options, dependencies) {
      this._options = options;
      options.checkCRC = options.checkCRC !== false;
      this._hasIHDR = false;
      this._hasIEND = false;
      this._emittedHeadersFinished = false;
      this._palette = [];
      this._colorType = 0;
      this._chunks = {};
      this._chunks[constants.TYPE_IHDR] = this._handleIHDR.bind(this);
      this._chunks[constants.TYPE_IEND] = this._handleIEND.bind(this);
      this._chunks[constants.TYPE_IDAT] = this._handleIDAT.bind(this);
      this._chunks[constants.TYPE_PLTE] = this._handlePLTE.bind(this);
      this._chunks[constants.TYPE_tRNS] = this._handleTRNS.bind(this);
      this._chunks[constants.TYPE_gAMA] = this._handleGAMA.bind(this);
      this.read = dependencies.read;
      this.error = dependencies.error;
      this.metadata = dependencies.metadata;
      this.gamma = dependencies.gamma;
      this.transColor = dependencies.transColor;
      this.palette = dependencies.palette;
      this.parsed = dependencies.parsed;
      this.inflateData = dependencies.inflateData;
      this.finished = dependencies.finished;
      this.simpleTransparency = dependencies.simpleTransparency;
      this.headersFinished = dependencies.headersFinished || function() {
      };
    };
    Parser.prototype.start = function() {
      this.read(constants.PNG_SIGNATURE.length, this._parseSignature.bind(this));
    };
    Parser.prototype._parseSignature = function(data) {
      let signature = constants.PNG_SIGNATURE;
      for (let i = 0; i < signature.length; i++) {
        if (data[i] !== signature[i]) {
          this.error(new Error("Invalid file signature"));
          return;
        }
      }
      this.read(8, this._parseChunkBegin.bind(this));
    };
    Parser.prototype._parseChunkBegin = function(data) {
      let length = data.readUInt32BE(0);
      let type = data.readUInt32BE(4);
      let name = "";
      for (let i = 4; i < 8; i++) {
        name += String.fromCharCode(data[i]);
      }
      let ancillary = Boolean(data[4] & 32);
      if (!this._hasIHDR && type !== constants.TYPE_IHDR) {
        this.error(new Error("Expected IHDR on beggining"));
        return;
      }
      this._crc = new CrcCalculator();
      this._crc.write(Buffer.from(name));
      if (this._chunks[type]) {
        return this._chunks[type](length);
      }
      if (!ancillary) {
        this.error(new Error("Unsupported critical chunk type " + name));
        return;
      }
      this.read(length + 4, this._skipChunk.bind(this));
    };
    Parser.prototype._skipChunk = function() {
      this.read(8, this._parseChunkBegin.bind(this));
    };
    Parser.prototype._handleChunkEnd = function() {
      this.read(4, this._parseChunkEnd.bind(this));
    };
    Parser.prototype._parseChunkEnd = function(data) {
      let fileCrc = data.readInt32BE(0);
      let calcCrc = this._crc.crc32();
      if (this._options.checkCRC && calcCrc !== fileCrc) {
        this.error(new Error("Crc error - " + fileCrc + " - " + calcCrc));
        return;
      }
      if (!this._hasIEND) {
        this.read(8, this._parseChunkBegin.bind(this));
      }
    };
    Parser.prototype._handleIHDR = function(length) {
      this.read(length, this._parseIHDR.bind(this));
    };
    Parser.prototype._parseIHDR = function(data) {
      this._crc.write(data);
      let width = data.readUInt32BE(0);
      let height = data.readUInt32BE(4);
      let depth = data[8];
      let colorType = data[9];
      let compr = data[10];
      let filter = data[11];
      let interlace = data[12];
      if (depth !== 8 && depth !== 4 && depth !== 2 && depth !== 1 && depth !== 16) {
        this.error(new Error("Unsupported bit depth " + depth));
        return;
      }
      if (!(colorType in constants.COLORTYPE_TO_BPP_MAP)) {
        this.error(new Error("Unsupported color type"));
        return;
      }
      if (compr !== 0) {
        this.error(new Error("Unsupported compression method"));
        return;
      }
      if (filter !== 0) {
        this.error(new Error("Unsupported filter method"));
        return;
      }
      if (interlace !== 0 && interlace !== 1) {
        this.error(new Error("Unsupported interlace method"));
        return;
      }
      this._colorType = colorType;
      let bpp = constants.COLORTYPE_TO_BPP_MAP[this._colorType];
      this._hasIHDR = true;
      this.metadata({
        width,
        height,
        depth,
        interlace: Boolean(interlace),
        palette: Boolean(colorType & constants.COLORTYPE_PALETTE),
        color: Boolean(colorType & constants.COLORTYPE_COLOR),
        alpha: Boolean(colorType & constants.COLORTYPE_ALPHA),
        bpp,
        colorType
      });
      this._handleChunkEnd();
    };
    Parser.prototype._handlePLTE = function(length) {
      this.read(length, this._parsePLTE.bind(this));
    };
    Parser.prototype._parsePLTE = function(data) {
      this._crc.write(data);
      let entries = Math.floor(data.length / 3);
      for (let i = 0; i < entries; i++) {
        this._palette.push([data[i * 3], data[i * 3 + 1], data[i * 3 + 2], 255]);
      }
      this.palette(this._palette);
      this._handleChunkEnd();
    };
    Parser.prototype._handleTRNS = function(length) {
      this.simpleTransparency();
      this.read(length, this._parseTRNS.bind(this));
    };
    Parser.prototype._parseTRNS = function(data) {
      this._crc.write(data);
      if (this._colorType === constants.COLORTYPE_PALETTE_COLOR) {
        if (this._palette.length === 0) {
          this.error(new Error("Transparency chunk must be after palette"));
          return;
        }
        if (data.length > this._palette.length) {
          this.error(new Error("More transparent colors than palette size"));
          return;
        }
        for (let i = 0; i < data.length; i++) {
          this._palette[i][3] = data[i];
        }
        this.palette(this._palette);
      }
      if (this._colorType === constants.COLORTYPE_GRAYSCALE) {
        this.transColor([data.readUInt16BE(0)]);
      }
      if (this._colorType === constants.COLORTYPE_COLOR) {
        this.transColor([
          data.readUInt16BE(0),
          data.readUInt16BE(2),
          data.readUInt16BE(4)
        ]);
      }
      this._handleChunkEnd();
    };
    Parser.prototype._handleGAMA = function(length) {
      this.read(length, this._parseGAMA.bind(this));
    };
    Parser.prototype._parseGAMA = function(data) {
      this._crc.write(data);
      this.gamma(data.readUInt32BE(0) / constants.GAMMA_DIVISION);
      this._handleChunkEnd();
    };
    Parser.prototype._handleIDAT = function(length) {
      if (!this._emittedHeadersFinished) {
        this._emittedHeadersFinished = true;
        this.headersFinished();
      }
      this.read(-length, this._parseIDAT.bind(this, length));
    };
    Parser.prototype._parseIDAT = function(length, data) {
      this._crc.write(data);
      if (this._colorType === constants.COLORTYPE_PALETTE_COLOR && this._palette.length === 0) {
        throw new Error("Expected palette not found");
      }
      this.inflateData(data);
      let leftOverLength = length - data.length;
      if (leftOverLength > 0) {
        this._handleIDAT(leftOverLength);
      } else {
        this._handleChunkEnd();
      }
    };
    Parser.prototype._handleIEND = function(length) {
      this.read(length, this._parseIEND.bind(this));
    };
    Parser.prototype._parseIEND = function(data) {
      this._crc.write(data);
      this._hasIEND = true;
      this._handleChunkEnd();
      if (this.finished) {
        this.finished();
      }
    };
  }
});

// node_modules/pngjs/lib/bitmapper.js
var require_bitmapper = __commonJS({
  "node_modules/pngjs/lib/bitmapper.js"(exports) {
    "use strict";
    var interlaceUtils = require_interlace();
    var pixelBppMapper = [
      // 0 - dummy entry
      function() {
      },
      // 1 - L
      // 0: 0, 1: 0, 2: 0, 3: 0xff
      function(pxData, data, pxPos, rawPos) {
        if (rawPos === data.length) {
          throw new Error("Ran out of data");
        }
        let pixel = data[rawPos];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = 255;
      },
      // 2 - LA
      // 0: 0, 1: 0, 2: 0, 3: 1
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 1 >= data.length) {
          throw new Error("Ran out of data");
        }
        let pixel = data[rawPos];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = data[rawPos + 1];
      },
      // 3 - RGB
      // 0: 0, 1: 1, 2: 2, 3: 0xff
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 2 >= data.length) {
          throw new Error("Ran out of data");
        }
        pxData[pxPos] = data[rawPos];
        pxData[pxPos + 1] = data[rawPos + 1];
        pxData[pxPos + 2] = data[rawPos + 2];
        pxData[pxPos + 3] = 255;
      },
      // 4 - RGBA
      // 0: 0, 1: 1, 2: 2, 3: 3
      function(pxData, data, pxPos, rawPos) {
        if (rawPos + 3 >= data.length) {
          throw new Error("Ran out of data");
        }
        pxData[pxPos] = data[rawPos];
        pxData[pxPos + 1] = data[rawPos + 1];
        pxData[pxPos + 2] = data[rawPos + 2];
        pxData[pxPos + 3] = data[rawPos + 3];
      }
    ];
    var pixelBppCustomMapper = [
      // 0 - dummy entry
      function() {
      },
      // 1 - L
      // 0: 0, 1: 0, 2: 0, 3: 0xff
      function(pxData, pixelData, pxPos, maxBit) {
        let pixel = pixelData[0];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = maxBit;
      },
      // 2 - LA
      // 0: 0, 1: 0, 2: 0, 3: 1
      function(pxData, pixelData, pxPos) {
        let pixel = pixelData[0];
        pxData[pxPos] = pixel;
        pxData[pxPos + 1] = pixel;
        pxData[pxPos + 2] = pixel;
        pxData[pxPos + 3] = pixelData[1];
      },
      // 3 - RGB
      // 0: 0, 1: 1, 2: 2, 3: 0xff
      function(pxData, pixelData, pxPos, maxBit) {
        pxData[pxPos] = pixelData[0];
        pxData[pxPos + 1] = pixelData[1];
        pxData[pxPos + 2] = pixelData[2];
        pxData[pxPos + 3] = maxBit;
      },
      // 4 - RGBA
      // 0: 0, 1: 1, 2: 2, 3: 3
      function(pxData, pixelData, pxPos) {
        pxData[pxPos] = pixelData[0];
        pxData[pxPos + 1] = pixelData[1];
        pxData[pxPos + 2] = pixelData[2];
        pxData[pxPos + 3] = pixelData[3];
      }
    ];
    function bitRetriever(data, depth) {
      let leftOver = [];
      let i = 0;
      function split() {
        if (i === data.length) {
          throw new Error("Ran out of data");
        }
        let byte = data[i];
        i++;
        let byte8, byte7, byte6, byte5, byte4, byte3, byte2, byte1;
        switch (depth) {
          default:
            throw new Error("unrecognised depth");
          case 16:
            byte2 = data[i];
            i++;
            leftOver.push((byte << 8) + byte2);
            break;
          case 4:
            byte2 = byte & 15;
            byte1 = byte >> 4;
            leftOver.push(byte1, byte2);
            break;
          case 2:
            byte4 = byte & 3;
            byte3 = byte >> 2 & 3;
            byte2 = byte >> 4 & 3;
            byte1 = byte >> 6 & 3;
            leftOver.push(byte1, byte2, byte3, byte4);
            break;
          case 1:
            byte8 = byte & 1;
            byte7 = byte >> 1 & 1;
            byte6 = byte >> 2 & 1;
            byte5 = byte >> 3 & 1;
            byte4 = byte >> 4 & 1;
            byte3 = byte >> 5 & 1;
            byte2 = byte >> 6 & 1;
            byte1 = byte >> 7 & 1;
            leftOver.push(byte1, byte2, byte3, byte4, byte5, byte6, byte7, byte8);
            break;
        }
      }
      return {
        get: function(count) {
          while (leftOver.length < count) {
            split();
          }
          let returner = leftOver.slice(0, count);
          leftOver = leftOver.slice(count);
          return returner;
        },
        resetAfterLine: function() {
          leftOver.length = 0;
        },
        end: function() {
          if (i !== data.length) {
            throw new Error("extra data found");
          }
        }
      };
    }
    function mapImage8Bit(image, pxData, getPxPos, bpp, data, rawPos) {
      let imageWidth = image.width;
      let imageHeight = image.height;
      let imagePass = image.index;
      for (let y = 0; y < imageHeight; y++) {
        for (let x = 0; x < imageWidth; x++) {
          let pxPos = getPxPos(x, y, imagePass);
          pixelBppMapper[bpp](pxData, data, pxPos, rawPos);
          rawPos += bpp;
        }
      }
      return rawPos;
    }
    function mapImageCustomBit(image, pxData, getPxPos, bpp, bits, maxBit) {
      let imageWidth = image.width;
      let imageHeight = image.height;
      let imagePass = image.index;
      for (let y = 0; y < imageHeight; y++) {
        for (let x = 0; x < imageWidth; x++) {
          let pixelData = bits.get(bpp);
          let pxPos = getPxPos(x, y, imagePass);
          pixelBppCustomMapper[bpp](pxData, pixelData, pxPos, maxBit);
        }
        bits.resetAfterLine();
      }
    }
    exports.dataToBitMap = function(data, bitmapInfo) {
      let width = bitmapInfo.width;
      let height = bitmapInfo.height;
      let depth = bitmapInfo.depth;
      let bpp = bitmapInfo.bpp;
      let interlace = bitmapInfo.interlace;
      let bits;
      if (depth !== 8) {
        bits = bitRetriever(data, depth);
      }
      let pxData;
      if (depth <= 8) {
        pxData = Buffer.alloc(width * height * 4);
      } else {
        pxData = new Uint16Array(width * height * 4);
      }
      let maxBit = Math.pow(2, depth) - 1;
      let rawPos = 0;
      let images;
      let getPxPos;
      if (interlace) {
        images = interlaceUtils.getImagePasses(width, height);
        getPxPos = interlaceUtils.getInterlaceIterator(width, height);
      } else {
        let nonInterlacedPxPos = 0;
        getPxPos = function() {
          let returner = nonInterlacedPxPos;
          nonInterlacedPxPos += 4;
          return returner;
        };
        images = [{ width, height }];
      }
      for (let imageIndex = 0; imageIndex < images.length; imageIndex++) {
        if (depth === 8) {
          rawPos = mapImage8Bit(
            images[imageIndex],
            pxData,
            getPxPos,
            bpp,
            data,
            rawPos
          );
        } else {
          mapImageCustomBit(
            images[imageIndex],
            pxData,
            getPxPos,
            bpp,
            bits,
            maxBit
          );
        }
      }
      if (depth === 8) {
        if (rawPos !== data.length) {
          throw new Error("extra data found");
        }
      } else {
        bits.end();
      }
      return pxData;
    };
  }
});

// node_modules/pngjs/lib/format-normaliser.js
var require_format_normaliser = __commonJS({
  "node_modules/pngjs/lib/format-normaliser.js"(exports, module) {
    "use strict";
    function dePalette(indata, outdata, width, height, palette) {
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let color = palette[indata[pxPos]];
          if (!color) {
            throw new Error("index " + indata[pxPos] + " not in palette");
          }
          for (let i = 0; i < 4; i++) {
            outdata[pxPos + i] = color[i];
          }
          pxPos += 4;
        }
      }
    }
    function replaceTransparentColor(indata, outdata, width, height, transColor) {
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let makeTrans = false;
          if (transColor.length === 1) {
            if (transColor[0] === indata[pxPos]) {
              makeTrans = true;
            }
          } else if (transColor[0] === indata[pxPos] && transColor[1] === indata[pxPos + 1] && transColor[2] === indata[pxPos + 2]) {
            makeTrans = true;
          }
          if (makeTrans) {
            for (let i = 0; i < 4; i++) {
              outdata[pxPos + i] = 0;
            }
          }
          pxPos += 4;
        }
      }
    }
    function scaleDepth(indata, outdata, width, height, depth) {
      let maxOutSample = 255;
      let maxInSample = Math.pow(2, depth) - 1;
      let pxPos = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          for (let i = 0; i < 4; i++) {
            outdata[pxPos + i] = Math.floor(
              indata[pxPos + i] * maxOutSample / maxInSample + 0.5
            );
          }
          pxPos += 4;
        }
      }
    }
    module.exports = function(indata, imageData, skipRescale = false) {
      let depth = imageData.depth;
      let width = imageData.width;
      let height = imageData.height;
      let colorType = imageData.colorType;
      let transColor = imageData.transColor;
      let palette = imageData.palette;
      let outdata = indata;
      if (colorType === 3) {
        dePalette(indata, outdata, width, height, palette);
      } else {
        if (transColor) {
          replaceTransparentColor(indata, outdata, width, height, transColor);
        }
        if (depth !== 8 && !skipRescale) {
          if (depth === 16) {
            outdata = Buffer.alloc(width * height * 4);
          }
          scaleDepth(indata, outdata, width, height, depth);
        }
      }
      return outdata;
    };
  }
});

// node_modules/pngjs/lib/parser-async.js
var require_parser_async = __commonJS({
  "node_modules/pngjs/lib/parser-async.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var zlib = __require("zlib");
    var ChunkStream = require_chunkstream();
    var FilterAsync = require_filter_parse_async();
    var Parser = require_parser();
    var bitmapper = require_bitmapper();
    var formatNormaliser = require_format_normaliser();
    var ParserAsync = module.exports = function(options) {
      ChunkStream.call(this);
      this._parser = new Parser(options, {
        read: this.read.bind(this),
        error: this._handleError.bind(this),
        metadata: this._handleMetaData.bind(this),
        gamma: this.emit.bind(this, "gamma"),
        palette: this._handlePalette.bind(this),
        transColor: this._handleTransColor.bind(this),
        finished: this._finished.bind(this),
        inflateData: this._inflateData.bind(this),
        simpleTransparency: this._simpleTransparency.bind(this),
        headersFinished: this._headersFinished.bind(this)
      });
      this._options = options;
      this.writable = true;
      this._parser.start();
    };
    util.inherits(ParserAsync, ChunkStream);
    ParserAsync.prototype._handleError = function(err) {
      this.emit("error", err);
      this.writable = false;
      this.destroy();
      if (this._inflate && this._inflate.destroy) {
        this._inflate.destroy();
      }
      if (this._filter) {
        this._filter.destroy();
        this._filter.on("error", function() {
        });
      }
      this.errord = true;
    };
    ParserAsync.prototype._inflateData = function(data) {
      if (!this._inflate) {
        if (this._bitmapInfo.interlace) {
          this._inflate = zlib.createInflate();
          this._inflate.on("error", this.emit.bind(this, "error"));
          this._filter.on("complete", this._complete.bind(this));
          this._inflate.pipe(this._filter);
        } else {
          let rowSize = (this._bitmapInfo.width * this._bitmapInfo.bpp * this._bitmapInfo.depth + 7 >> 3) + 1;
          let imageSize = rowSize * this._bitmapInfo.height;
          let chunkSize = Math.max(imageSize, zlib.Z_MIN_CHUNK);
          this._inflate = zlib.createInflate({ chunkSize });
          let leftToInflate = imageSize;
          let emitError = this.emit.bind(this, "error");
          this._inflate.on("error", function(err) {
            if (!leftToInflate) {
              return;
            }
            emitError(err);
          });
          this._filter.on("complete", this._complete.bind(this));
          let filterWrite = this._filter.write.bind(this._filter);
          this._inflate.on("data", function(chunk) {
            if (!leftToInflate) {
              return;
            }
            if (chunk.length > leftToInflate) {
              chunk = chunk.slice(0, leftToInflate);
            }
            leftToInflate -= chunk.length;
            filterWrite(chunk);
          });
          this._inflate.on("end", this._filter.end.bind(this._filter));
        }
      }
      this._inflate.write(data);
    };
    ParserAsync.prototype._handleMetaData = function(metaData) {
      this._metaData = metaData;
      this._bitmapInfo = Object.create(metaData);
      this._filter = new FilterAsync(this._bitmapInfo);
    };
    ParserAsync.prototype._handleTransColor = function(transColor) {
      this._bitmapInfo.transColor = transColor;
    };
    ParserAsync.prototype._handlePalette = function(palette) {
      this._bitmapInfo.palette = palette;
    };
    ParserAsync.prototype._simpleTransparency = function() {
      this._metaData.alpha = true;
    };
    ParserAsync.prototype._headersFinished = function() {
      this.emit("metadata", this._metaData);
    };
    ParserAsync.prototype._finished = function() {
      if (this.errord) {
        return;
      }
      if (!this._inflate) {
        this.emit("error", "No Inflate block");
      } else {
        this._inflate.end();
      }
    };
    ParserAsync.prototype._complete = function(filteredData) {
      if (this.errord) {
        return;
      }
      let normalisedBitmapData;
      try {
        let bitmapData = bitmapper.dataToBitMap(filteredData, this._bitmapInfo);
        normalisedBitmapData = formatNormaliser(
          bitmapData,
          this._bitmapInfo,
          this._options.skipRescale
        );
        bitmapData = null;
      } catch (ex) {
        this._handleError(ex);
        return;
      }
      this.emit("parsed", normalisedBitmapData);
    };
  }
});

// node_modules/pngjs/lib/bitpacker.js
var require_bitpacker = __commonJS({
  "node_modules/pngjs/lib/bitpacker.js"(exports, module) {
    "use strict";
    var constants = require_constants();
    module.exports = function(dataIn, width, height, options) {
      let outHasAlpha = [constants.COLORTYPE_COLOR_ALPHA, constants.COLORTYPE_ALPHA].indexOf(
        options.colorType
      ) !== -1;
      if (options.colorType === options.inputColorType) {
        let bigEndian = (function() {
          let buffer = new ArrayBuffer(2);
          new DataView(buffer).setInt16(
            0,
            256,
            true
            /* littleEndian */
          );
          return new Int16Array(buffer)[0] !== 256;
        })();
        if (options.bitDepth === 8 || options.bitDepth === 16 && bigEndian) {
          return dataIn;
        }
      }
      let data = options.bitDepth !== 16 ? dataIn : new Uint16Array(dataIn.buffer);
      let maxValue = 255;
      let inBpp = constants.COLORTYPE_TO_BPP_MAP[options.inputColorType];
      if (inBpp === 4 && !options.inputHasAlpha) {
        inBpp = 3;
      }
      let outBpp = constants.COLORTYPE_TO_BPP_MAP[options.colorType];
      if (options.bitDepth === 16) {
        maxValue = 65535;
        outBpp *= 2;
      }
      let outData = Buffer.alloc(width * height * outBpp);
      let inIndex = 0;
      let outIndex = 0;
      let bgColor = options.bgColor || {};
      if (bgColor.red === void 0) {
        bgColor.red = maxValue;
      }
      if (bgColor.green === void 0) {
        bgColor.green = maxValue;
      }
      if (bgColor.blue === void 0) {
        bgColor.blue = maxValue;
      }
      function getRGBA() {
        let red;
        let green;
        let blue;
        let alpha = maxValue;
        switch (options.inputColorType) {
          case constants.COLORTYPE_COLOR_ALPHA:
            alpha = data[inIndex + 3];
            red = data[inIndex];
            green = data[inIndex + 1];
            blue = data[inIndex + 2];
            break;
          case constants.COLORTYPE_COLOR:
            red = data[inIndex];
            green = data[inIndex + 1];
            blue = data[inIndex + 2];
            break;
          case constants.COLORTYPE_ALPHA:
            alpha = data[inIndex + 1];
            red = data[inIndex];
            green = red;
            blue = red;
            break;
          case constants.COLORTYPE_GRAYSCALE:
            red = data[inIndex];
            green = red;
            blue = red;
            break;
          default:
            throw new Error(
              "input color type:" + options.inputColorType + " is not supported at present"
            );
        }
        if (options.inputHasAlpha) {
          if (!outHasAlpha) {
            alpha /= maxValue;
            red = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.red + alpha * red), 0),
              maxValue
            );
            green = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.green + alpha * green), 0),
              maxValue
            );
            blue = Math.min(
              Math.max(Math.round((1 - alpha) * bgColor.blue + alpha * blue), 0),
              maxValue
            );
          }
        }
        return { red, green, blue, alpha };
      }
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let rgba = getRGBA(data, inIndex);
          switch (options.colorType) {
            case constants.COLORTYPE_COLOR_ALPHA:
            case constants.COLORTYPE_COLOR:
              if (options.bitDepth === 8) {
                outData[outIndex] = rgba.red;
                outData[outIndex + 1] = rgba.green;
                outData[outIndex + 2] = rgba.blue;
                if (outHasAlpha) {
                  outData[outIndex + 3] = rgba.alpha;
                }
              } else {
                outData.writeUInt16BE(rgba.red, outIndex);
                outData.writeUInt16BE(rgba.green, outIndex + 2);
                outData.writeUInt16BE(rgba.blue, outIndex + 4);
                if (outHasAlpha) {
                  outData.writeUInt16BE(rgba.alpha, outIndex + 6);
                }
              }
              break;
            case constants.COLORTYPE_ALPHA:
            case constants.COLORTYPE_GRAYSCALE: {
              let grayscale = (rgba.red + rgba.green + rgba.blue) / 3;
              if (options.bitDepth === 8) {
                outData[outIndex] = grayscale;
                if (outHasAlpha) {
                  outData[outIndex + 1] = rgba.alpha;
                }
              } else {
                outData.writeUInt16BE(grayscale, outIndex);
                if (outHasAlpha) {
                  outData.writeUInt16BE(rgba.alpha, outIndex + 2);
                }
              }
              break;
            }
            default:
              throw new Error("unrecognised color Type " + options.colorType);
          }
          inIndex += inBpp;
          outIndex += outBpp;
        }
      }
      return outData;
    };
  }
});

// node_modules/pngjs/lib/filter-pack.js
var require_filter_pack = __commonJS({
  "node_modules/pngjs/lib/filter-pack.js"(exports, module) {
    "use strict";
    var paethPredictor = require_paeth_predictor();
    function filterNone(pxData, pxPos, byteWidth, rawData, rawPos) {
      for (let x = 0; x < byteWidth; x++) {
        rawData[rawPos + x] = pxData[pxPos + x];
      }
    }
    function filterSumNone(pxData, pxPos, byteWidth) {
      let sum = 0;
      let length = pxPos + byteWidth;
      for (let i = pxPos; i < length; i++) {
        sum += Math.abs(pxData[i]);
      }
      return sum;
    }
    function filterSub(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let val = pxData[pxPos + x] - left;
        rawData[rawPos + x] = val;
      }
    }
    function filterSumSub(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let val = pxData[pxPos + x] - left;
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterUp(pxData, pxPos, byteWidth, rawData, rawPos) {
      for (let x = 0; x < byteWidth; x++) {
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - up;
        rawData[rawPos + x] = val;
      }
    }
    function filterSumUp(pxData, pxPos, byteWidth) {
      let sum = 0;
      let length = pxPos + byteWidth;
      for (let x = pxPos; x < length; x++) {
        let up = pxPos > 0 ? pxData[x - byteWidth] : 0;
        let val = pxData[x] - up;
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterAvg(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - (left + up >> 1);
        rawData[rawPos + x] = val;
      }
    }
    function filterSumAvg(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let val = pxData[pxPos + x] - (left + up >> 1);
        sum += Math.abs(val);
      }
      return sum;
    }
    function filterPaeth(pxData, pxPos, byteWidth, rawData, rawPos, bpp) {
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
        let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
        rawData[rawPos + x] = val;
      }
    }
    function filterSumPaeth(pxData, pxPos, byteWidth, bpp) {
      let sum = 0;
      for (let x = 0; x < byteWidth; x++) {
        let left = x >= bpp ? pxData[pxPos + x - bpp] : 0;
        let up = pxPos > 0 ? pxData[pxPos + x - byteWidth] : 0;
        let upleft = pxPos > 0 && x >= bpp ? pxData[pxPos + x - (byteWidth + bpp)] : 0;
        let val = pxData[pxPos + x] - paethPredictor(left, up, upleft);
        sum += Math.abs(val);
      }
      return sum;
    }
    var filters = {
      0: filterNone,
      1: filterSub,
      2: filterUp,
      3: filterAvg,
      4: filterPaeth
    };
    var filterSums = {
      0: filterSumNone,
      1: filterSumSub,
      2: filterSumUp,
      3: filterSumAvg,
      4: filterSumPaeth
    };
    module.exports = function(pxData, width, height, options, bpp) {
      let filterTypes;
      if (!("filterType" in options) || options.filterType === -1) {
        filterTypes = [0, 1, 2, 3, 4];
      } else if (typeof options.filterType === "number") {
        filterTypes = [options.filterType];
      } else {
        throw new Error("unrecognised filter types");
      }
      if (options.bitDepth === 16) {
        bpp *= 2;
      }
      let byteWidth = width * bpp;
      let rawPos = 0;
      let pxPos = 0;
      let rawData = Buffer.alloc((byteWidth + 1) * height);
      let sel = filterTypes[0];
      for (let y = 0; y < height; y++) {
        if (filterTypes.length > 1) {
          let min = Infinity;
          for (let i = 0; i < filterTypes.length; i++) {
            let sum = filterSums[filterTypes[i]](pxData, pxPos, byteWidth, bpp);
            if (sum < min) {
              sel = filterTypes[i];
              min = sum;
            }
          }
        }
        rawData[rawPos] = sel;
        rawPos++;
        filters[sel](pxData, pxPos, byteWidth, rawData, rawPos, bpp);
        rawPos += byteWidth;
        pxPos += byteWidth;
      }
      return rawData;
    };
  }
});

// node_modules/pngjs/lib/packer.js
var require_packer = __commonJS({
  "node_modules/pngjs/lib/packer.js"(exports, module) {
    "use strict";
    var constants = require_constants();
    var CrcStream = require_crc();
    var bitPacker = require_bitpacker();
    var filter = require_filter_pack();
    var zlib = __require("zlib");
    var Packer = module.exports = function(options) {
      this._options = options;
      options.deflateChunkSize = options.deflateChunkSize || 32 * 1024;
      options.deflateLevel = options.deflateLevel != null ? options.deflateLevel : 9;
      options.deflateStrategy = options.deflateStrategy != null ? options.deflateStrategy : 3;
      options.inputHasAlpha = options.inputHasAlpha != null ? options.inputHasAlpha : true;
      options.deflateFactory = options.deflateFactory || zlib.createDeflate;
      options.bitDepth = options.bitDepth || 8;
      options.colorType = typeof options.colorType === "number" ? options.colorType : constants.COLORTYPE_COLOR_ALPHA;
      options.inputColorType = typeof options.inputColorType === "number" ? options.inputColorType : constants.COLORTYPE_COLOR_ALPHA;
      if ([
        constants.COLORTYPE_GRAYSCALE,
        constants.COLORTYPE_COLOR,
        constants.COLORTYPE_COLOR_ALPHA,
        constants.COLORTYPE_ALPHA
      ].indexOf(options.colorType) === -1) {
        throw new Error(
          "option color type:" + options.colorType + " is not supported at present"
        );
      }
      if ([
        constants.COLORTYPE_GRAYSCALE,
        constants.COLORTYPE_COLOR,
        constants.COLORTYPE_COLOR_ALPHA,
        constants.COLORTYPE_ALPHA
      ].indexOf(options.inputColorType) === -1) {
        throw new Error(
          "option input color type:" + options.inputColorType + " is not supported at present"
        );
      }
      if (options.bitDepth !== 8 && options.bitDepth !== 16) {
        throw new Error(
          "option bit depth:" + options.bitDepth + " is not supported at present"
        );
      }
    };
    Packer.prototype.getDeflateOptions = function() {
      return {
        chunkSize: this._options.deflateChunkSize,
        level: this._options.deflateLevel,
        strategy: this._options.deflateStrategy
      };
    };
    Packer.prototype.createDeflate = function() {
      return this._options.deflateFactory(this.getDeflateOptions());
    };
    Packer.prototype.filterData = function(data, width, height) {
      let packedData = bitPacker(data, width, height, this._options);
      let bpp = constants.COLORTYPE_TO_BPP_MAP[this._options.colorType];
      let filteredData = filter(packedData, width, height, this._options, bpp);
      return filteredData;
    };
    Packer.prototype._packChunk = function(type, data) {
      let len = data ? data.length : 0;
      let buf = Buffer.alloc(len + 12);
      buf.writeUInt32BE(len, 0);
      buf.writeUInt32BE(type, 4);
      if (data) {
        data.copy(buf, 8);
      }
      buf.writeInt32BE(
        CrcStream.crc32(buf.slice(4, buf.length - 4)),
        buf.length - 4
      );
      return buf;
    };
    Packer.prototype.packGAMA = function(gamma) {
      let buf = Buffer.alloc(4);
      buf.writeUInt32BE(Math.floor(gamma * constants.GAMMA_DIVISION), 0);
      return this._packChunk(constants.TYPE_gAMA, buf);
    };
    Packer.prototype.packIHDR = function(width, height) {
      let buf = Buffer.alloc(13);
      buf.writeUInt32BE(width, 0);
      buf.writeUInt32BE(height, 4);
      buf[8] = this._options.bitDepth;
      buf[9] = this._options.colorType;
      buf[10] = 0;
      buf[11] = 0;
      buf[12] = 0;
      return this._packChunk(constants.TYPE_IHDR, buf);
    };
    Packer.prototype.packIDAT = function(data) {
      return this._packChunk(constants.TYPE_IDAT, data);
    };
    Packer.prototype.packIEND = function() {
      return this._packChunk(constants.TYPE_IEND, null);
    };
  }
});

// node_modules/pngjs/lib/packer-async.js
var require_packer_async = __commonJS({
  "node_modules/pngjs/lib/packer-async.js"(exports, module) {
    "use strict";
    var util = __require("util");
    var Stream = __require("stream");
    var constants = require_constants();
    var Packer = require_packer();
    var PackerAsync = module.exports = function(opt) {
      Stream.call(this);
      let options = opt || {};
      this._packer = new Packer(options);
      this._deflate = this._packer.createDeflate();
      this.readable = true;
    };
    util.inherits(PackerAsync, Stream);
    PackerAsync.prototype.pack = function(data, width, height, gamma) {
      this.emit("data", Buffer.from(constants.PNG_SIGNATURE));
      this.emit("data", this._packer.packIHDR(width, height));
      if (gamma) {
        this.emit("data", this._packer.packGAMA(gamma));
      }
      let filteredData = this._packer.filterData(data, width, height);
      this._deflate.on("error", this.emit.bind(this, "error"));
      this._deflate.on(
        "data",
        function(compressedData) {
          this.emit("data", this._packer.packIDAT(compressedData));
        }.bind(this)
      );
      this._deflate.on(
        "end",
        function() {
          this.emit("data", this._packer.packIEND());
          this.emit("end");
        }.bind(this)
      );
      this._deflate.end(filteredData);
    };
  }
});

// node_modules/pngjs/lib/sync-inflate.js
var require_sync_inflate = __commonJS({
  "node_modules/pngjs/lib/sync-inflate.js"(exports, module) {
    "use strict";
    var assert = __require("assert").ok;
    var zlib = __require("zlib");
    var util = __require("util");
    var kMaxLength = __require("buffer").kMaxLength;
    function Inflate(opts) {
      if (!(this instanceof Inflate)) {
        return new Inflate(opts);
      }
      if (opts && opts.chunkSize < zlib.Z_MIN_CHUNK) {
        opts.chunkSize = zlib.Z_MIN_CHUNK;
      }
      zlib.Inflate.call(this, opts);
      this._offset = this._offset === void 0 ? this._outOffset : this._offset;
      this._buffer = this._buffer || this._outBuffer;
      if (opts && opts.maxLength != null) {
        this._maxLength = opts.maxLength;
      }
    }
    function createInflate(opts) {
      return new Inflate(opts);
    }
    function _close(engine, callback) {
      if (callback) {
        process.nextTick(callback);
      }
      if (!engine._handle) {
        return;
      }
      engine._handle.close();
      engine._handle = null;
    }
    Inflate.prototype._processChunk = function(chunk, flushFlag, asyncCb) {
      if (typeof asyncCb === "function") {
        return zlib.Inflate._processChunk.call(this, chunk, flushFlag, asyncCb);
      }
      let self = this;
      let availInBefore = chunk && chunk.length;
      let availOutBefore = this._chunkSize - this._offset;
      let leftToInflate = this._maxLength;
      let inOff = 0;
      let buffers = [];
      let nread = 0;
      let error;
      this.on("error", function(err) {
        error = err;
      });
      function handleChunk(availInAfter, availOutAfter) {
        if (self._hadError) {
          return;
        }
        let have = availOutBefore - availOutAfter;
        assert(have >= 0, "have should not go down");
        if (have > 0) {
          let out = self._buffer.slice(self._offset, self._offset + have);
          self._offset += have;
          if (out.length > leftToInflate) {
            out = out.slice(0, leftToInflate);
          }
          buffers.push(out);
          nread += out.length;
          leftToInflate -= out.length;
          if (leftToInflate === 0) {
            return false;
          }
        }
        if (availOutAfter === 0 || self._offset >= self._chunkSize) {
          availOutBefore = self._chunkSize;
          self._offset = 0;
          self._buffer = Buffer.allocUnsafe(self._chunkSize);
        }
        if (availOutAfter === 0) {
          inOff += availInBefore - availInAfter;
          availInBefore = availInAfter;
          return true;
        }
        return false;
      }
      assert(this._handle, "zlib binding closed");
      let res;
      do {
        res = this._handle.writeSync(
          flushFlag,
          chunk,
          // in
          inOff,
          // in_off
          availInBefore,
          // in_len
          this._buffer,
          // out
          this._offset,
          //out_off
          availOutBefore
        );
        res = res || this._writeState;
      } while (!this._hadError && handleChunk(res[0], res[1]));
      if (this._hadError) {
        throw error;
      }
      if (nread >= kMaxLength) {
        _close(this);
        throw new RangeError(
          "Cannot create final Buffer. It would be larger than 0x" + kMaxLength.toString(16) + " bytes"
        );
      }
      let buf = Buffer.concat(buffers, nread);
      _close(this);
      return buf;
    };
    util.inherits(Inflate, zlib.Inflate);
    function zlibBufferSync(engine, buffer) {
      if (typeof buffer === "string") {
        buffer = Buffer.from(buffer);
      }
      if (!(buffer instanceof Buffer)) {
        throw new TypeError("Not a string or buffer");
      }
      let flushFlag = engine._finishFlushFlag;
      if (flushFlag == null) {
        flushFlag = zlib.Z_FINISH;
      }
      return engine._processChunk(buffer, flushFlag);
    }
    function inflateSync(buffer, opts) {
      return zlibBufferSync(new Inflate(opts), buffer);
    }
    module.exports = exports = inflateSync;
    exports.Inflate = Inflate;
    exports.createInflate = createInflate;
    exports.inflateSync = inflateSync;
  }
});

// node_modules/pngjs/lib/sync-reader.js
var require_sync_reader = __commonJS({
  "node_modules/pngjs/lib/sync-reader.js"(exports, module) {
    "use strict";
    var SyncReader = module.exports = function(buffer) {
      this._buffer = buffer;
      this._reads = [];
    };
    SyncReader.prototype.read = function(length, callback) {
      this._reads.push({
        length: Math.abs(length),
        // if length < 0 then at most this length
        allowLess: length < 0,
        func: callback
      });
    };
    SyncReader.prototype.process = function() {
      while (this._reads.length > 0 && this._buffer.length) {
        let read = this._reads[0];
        if (this._buffer.length && (this._buffer.length >= read.length || read.allowLess)) {
          this._reads.shift();
          let buf = this._buffer;
          this._buffer = buf.slice(read.length);
          read.func.call(this, buf.slice(0, read.length));
        } else {
          break;
        }
      }
      if (this._reads.length > 0) {
        throw new Error("There are some read requests waitng on finished stream");
      }
      if (this._buffer.length > 0) {
        throw new Error("unrecognised content at end of stream");
      }
    };
  }
});

// node_modules/pngjs/lib/filter-parse-sync.js
var require_filter_parse_sync = __commonJS({
  "node_modules/pngjs/lib/filter-parse-sync.js"(exports) {
    "use strict";
    var SyncReader = require_sync_reader();
    var Filter = require_filter_parse();
    exports.process = function(inBuffer, bitmapInfo) {
      let outBuffers = [];
      let reader = new SyncReader(inBuffer);
      let filter = new Filter(bitmapInfo, {
        read: reader.read.bind(reader),
        write: function(bufferPart) {
          outBuffers.push(bufferPart);
        },
        complete: function() {
        }
      });
      filter.start();
      reader.process();
      return Buffer.concat(outBuffers);
    };
  }
});

// node_modules/pngjs/lib/parser-sync.js
var require_parser_sync = __commonJS({
  "node_modules/pngjs/lib/parser-sync.js"(exports, module) {
    "use strict";
    var hasSyncZlib = true;
    var zlib = __require("zlib");
    var inflateSync = require_sync_inflate();
    if (!zlib.deflateSync) {
      hasSyncZlib = false;
    }
    var SyncReader = require_sync_reader();
    var FilterSync = require_filter_parse_sync();
    var Parser = require_parser();
    var bitmapper = require_bitmapper();
    var formatNormaliser = require_format_normaliser();
    module.exports = function(buffer, options) {
      if (!hasSyncZlib) {
        throw new Error(
          "To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0"
        );
      }
      let err;
      function handleError(_err_) {
        err = _err_;
      }
      let metaData;
      function handleMetaData(_metaData_) {
        metaData = _metaData_;
      }
      function handleTransColor(transColor) {
        metaData.transColor = transColor;
      }
      function handlePalette(palette) {
        metaData.palette = palette;
      }
      function handleSimpleTransparency() {
        metaData.alpha = true;
      }
      let gamma;
      function handleGamma(_gamma_) {
        gamma = _gamma_;
      }
      let inflateDataList = [];
      function handleInflateData(inflatedData2) {
        inflateDataList.push(inflatedData2);
      }
      let reader = new SyncReader(buffer);
      let parser = new Parser(options, {
        read: reader.read.bind(reader),
        error: handleError,
        metadata: handleMetaData,
        gamma: handleGamma,
        palette: handlePalette,
        transColor: handleTransColor,
        inflateData: handleInflateData,
        simpleTransparency: handleSimpleTransparency
      });
      parser.start();
      reader.process();
      if (err) {
        throw err;
      }
      let inflateData = Buffer.concat(inflateDataList);
      inflateDataList.length = 0;
      let inflatedData;
      if (metaData.interlace) {
        inflatedData = zlib.inflateSync(inflateData);
      } else {
        let rowSize = (metaData.width * metaData.bpp * metaData.depth + 7 >> 3) + 1;
        let imageSize = rowSize * metaData.height;
        inflatedData = inflateSync(inflateData, {
          chunkSize: imageSize,
          maxLength: imageSize
        });
      }
      inflateData = null;
      if (!inflatedData || !inflatedData.length) {
        throw new Error("bad png - invalid inflate data response");
      }
      let unfilteredData = FilterSync.process(inflatedData, metaData);
      inflateData = null;
      let bitmapData = bitmapper.dataToBitMap(unfilteredData, metaData);
      unfilteredData = null;
      let normalisedBitmapData = formatNormaliser(
        bitmapData,
        metaData,
        options.skipRescale
      );
      metaData.data = normalisedBitmapData;
      metaData.gamma = gamma || 0;
      return metaData;
    };
  }
});

// node_modules/pngjs/lib/packer-sync.js
var require_packer_sync = __commonJS({
  "node_modules/pngjs/lib/packer-sync.js"(exports, module) {
    "use strict";
    var hasSyncZlib = true;
    var zlib = __require("zlib");
    if (!zlib.deflateSync) {
      hasSyncZlib = false;
    }
    var constants = require_constants();
    var Packer = require_packer();
    module.exports = function(metaData, opt) {
      if (!hasSyncZlib) {
        throw new Error(
          "To use the sync capability of this library in old node versions, please pin pngjs to v2.3.0"
        );
      }
      let options = opt || {};
      let packer = new Packer(options);
      let chunks = [];
      chunks.push(Buffer.from(constants.PNG_SIGNATURE));
      chunks.push(packer.packIHDR(metaData.width, metaData.height));
      if (metaData.gamma) {
        chunks.push(packer.packGAMA(metaData.gamma));
      }
      let filteredData = packer.filterData(
        metaData.data,
        metaData.width,
        metaData.height
      );
      let compressedData = zlib.deflateSync(
        filteredData,
        packer.getDeflateOptions()
      );
      filteredData = null;
      if (!compressedData || !compressedData.length) {
        throw new Error("bad png - invalid compressed data response");
      }
      chunks.push(packer.packIDAT(compressedData));
      chunks.push(packer.packIEND());
      return Buffer.concat(chunks);
    };
  }
});

// node_modules/pngjs/lib/png-sync.js
var require_png_sync = __commonJS({
  "node_modules/pngjs/lib/png-sync.js"(exports) {
    "use strict";
    var parse = require_parser_sync();
    var pack = require_packer_sync();
    exports.read = function(buffer, options) {
      return parse(buffer, options || {});
    };
    exports.write = function(png, options) {
      return pack(png, options);
    };
  }
});

// node_modules/pngjs/lib/png.js
var require_png = __commonJS({
  "node_modules/pngjs/lib/png.js"(exports) {
    "use strict";
    var util = __require("util");
    var Stream = __require("stream");
    var Parser = require_parser_async();
    var Packer = require_packer_async();
    var PNGSync = require_png_sync();
    var PNG6 = exports.PNG = function(options) {
      Stream.call(this);
      options = options || {};
      this.width = options.width | 0;
      this.height = options.height | 0;
      this.data = this.width > 0 && this.height > 0 ? Buffer.alloc(4 * this.width * this.height) : null;
      if (options.fill && this.data) {
        this.data.fill(0);
      }
      this.gamma = 0;
      this.readable = this.writable = true;
      this._parser = new Parser(options);
      this._parser.on("error", this.emit.bind(this, "error"));
      this._parser.on("close", this._handleClose.bind(this));
      this._parser.on("metadata", this._metadata.bind(this));
      this._parser.on("gamma", this._gamma.bind(this));
      this._parser.on(
        "parsed",
        function(data) {
          this.data = data;
          this.emit("parsed", data);
        }.bind(this)
      );
      this._packer = new Packer(options);
      this._packer.on("data", this.emit.bind(this, "data"));
      this._packer.on("end", this.emit.bind(this, "end"));
      this._parser.on("close", this._handleClose.bind(this));
      this._packer.on("error", this.emit.bind(this, "error"));
    };
    util.inherits(PNG6, Stream);
    PNG6.sync = PNGSync;
    PNG6.prototype.pack = function() {
      if (!this.data || !this.data.length) {
        this.emit("error", "No data provided");
        return this;
      }
      process.nextTick(
        function() {
          this._packer.pack(this.data, this.width, this.height, this.gamma);
        }.bind(this)
      );
      return this;
    };
    PNG6.prototype.parse = function(data, callback) {
      if (callback) {
        let onParsed, onError;
        onParsed = function(parsedData) {
          this.removeListener("error", onError);
          this.data = parsedData;
          callback(null, this);
        }.bind(this);
        onError = function(err) {
          this.removeListener("parsed", onParsed);
          callback(err, null);
        }.bind(this);
        this.once("parsed", onParsed);
        this.once("error", onError);
      }
      this.end(data);
      return this;
    };
    PNG6.prototype.write = function(data) {
      this._parser.write(data);
      return true;
    };
    PNG6.prototype.end = function(data) {
      this._parser.end(data);
    };
    PNG6.prototype._metadata = function(metadata) {
      this.width = metadata.width;
      this.height = metadata.height;
      this.emit("metadata", metadata);
    };
    PNG6.prototype._gamma = function(gamma) {
      this.gamma = gamma;
    };
    PNG6.prototype._handleClose = function() {
      if (!this._parser.writable && !this._packer.readable) {
        this.emit("close");
      }
    };
    PNG6.bitblt = function(src, dst, srcX, srcY, width, height, deltaX, deltaY) {
      srcX |= 0;
      srcY |= 0;
      width |= 0;
      height |= 0;
      deltaX |= 0;
      deltaY |= 0;
      if (srcX > src.width || srcY > src.height || srcX + width > src.width || srcY + height > src.height) {
        throw new Error("bitblt reading outside image");
      }
      if (deltaX > dst.width || deltaY > dst.height || deltaX + width > dst.width || deltaY + height > dst.height) {
        throw new Error("bitblt writing outside image");
      }
      for (let y = 0; y < height; y++) {
        src.data.copy(
          dst.data,
          (deltaY + y) * dst.width + deltaX << 2,
          (srcY + y) * src.width + srcX << 2,
          (srcY + y) * src.width + srcX + width << 2
        );
      }
    };
    PNG6.prototype.bitblt = function(dst, srcX, srcY, width, height, deltaX, deltaY) {
      PNG6.bitblt(this, dst, srcX, srcY, width, height, deltaX, deltaY);
      return this;
    };
    PNG6.adjustGamma = function(src) {
      if (src.gamma) {
        for (let y = 0; y < src.height; y++) {
          for (let x = 0; x < src.width; x++) {
            let idx = src.width * y + x << 2;
            for (let i = 0; i < 3; i++) {
              let sample = src.data[idx + i] / 255;
              sample = Math.pow(sample, 1 / 2.2 / src.gamma);
              src.data[idx + i] = Math.round(sample * 255);
            }
          }
        }
        src.gamma = 0;
      }
    };
    PNG6.prototype.adjustGamma = function() {
      PNG6.adjustGamma(this);
    };
  }
});

// node_modules/jpeg-js/lib/encoder.js
var require_encoder = __commonJS({
  "node_modules/jpeg-js/lib/encoder.js"(exports, module) {
    var btoa = btoa || function(buf) {
      return Buffer.from(buf).toString("base64");
    };
    function JPEGEncoder(quality) {
      var self = this;
      var fround = Math.round;
      var ffloor = Math.floor;
      var YTable = new Array(64);
      var UVTable = new Array(64);
      var fdtbl_Y = new Array(64);
      var fdtbl_UV = new Array(64);
      var YDC_HT;
      var UVDC_HT;
      var YAC_HT;
      var UVAC_HT;
      var bitcode = new Array(65535);
      var category = new Array(65535);
      var outputfDCTQuant = new Array(64);
      var DU = new Array(64);
      var byteout = [];
      var bytenew = 0;
      var bytepos = 7;
      var YDU = new Array(64);
      var UDU = new Array(64);
      var VDU = new Array(64);
      var clt = new Array(256);
      var RGB_YUV_TABLE = new Array(2048);
      var currentQuality;
      var ZigZag = [
        0,
        1,
        5,
        6,
        14,
        15,
        27,
        28,
        2,
        4,
        7,
        13,
        16,
        26,
        29,
        42,
        3,
        8,
        12,
        17,
        25,
        30,
        41,
        43,
        9,
        11,
        18,
        24,
        31,
        40,
        44,
        53,
        10,
        19,
        23,
        32,
        39,
        45,
        52,
        54,
        20,
        22,
        33,
        38,
        46,
        51,
        55,
        60,
        21,
        34,
        37,
        47,
        50,
        56,
        59,
        61,
        35,
        36,
        48,
        49,
        57,
        58,
        62,
        63
      ];
      var std_dc_luminance_nrcodes = [0, 0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
      var std_dc_luminance_values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      var std_ac_luminance_nrcodes = [0, 0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
      var std_ac_luminance_values = [
        1,
        2,
        3,
        0,
        4,
        17,
        5,
        18,
        33,
        49,
        65,
        6,
        19,
        81,
        97,
        7,
        34,
        113,
        20,
        50,
        129,
        145,
        161,
        8,
        35,
        66,
        177,
        193,
        21,
        82,
        209,
        240,
        36,
        51,
        98,
        114,
        130,
        9,
        10,
        22,
        23,
        24,
        25,
        26,
        37,
        38,
        39,
        40,
        41,
        42,
        52,
        53,
        54,
        55,
        56,
        57,
        58,
        67,
        68,
        69,
        70,
        71,
        72,
        73,
        74,
        83,
        84,
        85,
        86,
        87,
        88,
        89,
        90,
        99,
        100,
        101,
        102,
        103,
        104,
        105,
        106,
        115,
        116,
        117,
        118,
        119,
        120,
        121,
        122,
        131,
        132,
        133,
        134,
        135,
        136,
        137,
        138,
        146,
        147,
        148,
        149,
        150,
        151,
        152,
        153,
        154,
        162,
        163,
        164,
        165,
        166,
        167,
        168,
        169,
        170,
        178,
        179,
        180,
        181,
        182,
        183,
        184,
        185,
        186,
        194,
        195,
        196,
        197,
        198,
        199,
        200,
        201,
        202,
        210,
        211,
        212,
        213,
        214,
        215,
        216,
        217,
        218,
        225,
        226,
        227,
        228,
        229,
        230,
        231,
        232,
        233,
        234,
        241,
        242,
        243,
        244,
        245,
        246,
        247,
        248,
        249,
        250
      ];
      var std_dc_chrominance_nrcodes = [0, 0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
      var std_dc_chrominance_values = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
      var std_ac_chrominance_nrcodes = [0, 0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119];
      var std_ac_chrominance_values = [
        0,
        1,
        2,
        3,
        17,
        4,
        5,
        33,
        49,
        6,
        18,
        65,
        81,
        7,
        97,
        113,
        19,
        34,
        50,
        129,
        8,
        20,
        66,
        145,
        161,
        177,
        193,
        9,
        35,
        51,
        82,
        240,
        21,
        98,
        114,
        209,
        10,
        22,
        36,
        52,
        225,
        37,
        241,
        23,
        24,
        25,
        26,
        38,
        39,
        40,
        41,
        42,
        53,
        54,
        55,
        56,
        57,
        58,
        67,
        68,
        69,
        70,
        71,
        72,
        73,
        74,
        83,
        84,
        85,
        86,
        87,
        88,
        89,
        90,
        99,
        100,
        101,
        102,
        103,
        104,
        105,
        106,
        115,
        116,
        117,
        118,
        119,
        120,
        121,
        122,
        130,
        131,
        132,
        133,
        134,
        135,
        136,
        137,
        138,
        146,
        147,
        148,
        149,
        150,
        151,
        152,
        153,
        154,
        162,
        163,
        164,
        165,
        166,
        167,
        168,
        169,
        170,
        178,
        179,
        180,
        181,
        182,
        183,
        184,
        185,
        186,
        194,
        195,
        196,
        197,
        198,
        199,
        200,
        201,
        202,
        210,
        211,
        212,
        213,
        214,
        215,
        216,
        217,
        218,
        226,
        227,
        228,
        229,
        230,
        231,
        232,
        233,
        234,
        242,
        243,
        244,
        245,
        246,
        247,
        248,
        249,
        250
      ];
      function initQuantTables(sf) {
        var YQT = [
          16,
          11,
          10,
          16,
          24,
          40,
          51,
          61,
          12,
          12,
          14,
          19,
          26,
          58,
          60,
          55,
          14,
          13,
          16,
          24,
          40,
          57,
          69,
          56,
          14,
          17,
          22,
          29,
          51,
          87,
          80,
          62,
          18,
          22,
          37,
          56,
          68,
          109,
          103,
          77,
          24,
          35,
          55,
          64,
          81,
          104,
          113,
          92,
          49,
          64,
          78,
          87,
          103,
          121,
          120,
          101,
          72,
          92,
          95,
          98,
          112,
          100,
          103,
          99
        ];
        for (var i = 0; i < 64; i++) {
          var t = ffloor((YQT[i] * sf + 50) / 100);
          if (t < 1) {
            t = 1;
          } else if (t > 255) {
            t = 255;
          }
          YTable[ZigZag[i]] = t;
        }
        var UVQT = [
          17,
          18,
          24,
          47,
          99,
          99,
          99,
          99,
          18,
          21,
          26,
          66,
          99,
          99,
          99,
          99,
          24,
          26,
          56,
          99,
          99,
          99,
          99,
          99,
          47,
          66,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99,
          99
        ];
        for (var j = 0; j < 64; j++) {
          var u = ffloor((UVQT[j] * sf + 50) / 100);
          if (u < 1) {
            u = 1;
          } else if (u > 255) {
            u = 255;
          }
          UVTable[ZigZag[j]] = u;
        }
        var aasf = [
          1,
          1.387039845,
          1.306562965,
          1.175875602,
          1,
          0.785694958,
          0.5411961,
          0.275899379
        ];
        var k = 0;
        for (var row = 0; row < 8; row++) {
          for (var col = 0; col < 8; col++) {
            fdtbl_Y[k] = 1 / (YTable[ZigZag[k]] * aasf[row] * aasf[col] * 8);
            fdtbl_UV[k] = 1 / (UVTable[ZigZag[k]] * aasf[row] * aasf[col] * 8);
            k++;
          }
        }
      }
      function computeHuffmanTbl(nrcodes, std_table) {
        var codevalue = 0;
        var pos_in_table = 0;
        var HT = new Array();
        for (var k = 1; k <= 16; k++) {
          for (var j = 1; j <= nrcodes[k]; j++) {
            HT[std_table[pos_in_table]] = [];
            HT[std_table[pos_in_table]][0] = codevalue;
            HT[std_table[pos_in_table]][1] = k;
            pos_in_table++;
            codevalue++;
          }
          codevalue *= 2;
        }
        return HT;
      }
      function initHuffmanTbl() {
        YDC_HT = computeHuffmanTbl(std_dc_luminance_nrcodes, std_dc_luminance_values);
        UVDC_HT = computeHuffmanTbl(std_dc_chrominance_nrcodes, std_dc_chrominance_values);
        YAC_HT = computeHuffmanTbl(std_ac_luminance_nrcodes, std_ac_luminance_values);
        UVAC_HT = computeHuffmanTbl(std_ac_chrominance_nrcodes, std_ac_chrominance_values);
      }
      function initCategoryNumber() {
        var nrlower = 1;
        var nrupper = 2;
        for (var cat = 1; cat <= 15; cat++) {
          for (var nr = nrlower; nr < nrupper; nr++) {
            category[32767 + nr] = cat;
            bitcode[32767 + nr] = [];
            bitcode[32767 + nr][1] = cat;
            bitcode[32767 + nr][0] = nr;
          }
          for (var nrneg = -(nrupper - 1); nrneg <= -nrlower; nrneg++) {
            category[32767 + nrneg] = cat;
            bitcode[32767 + nrneg] = [];
            bitcode[32767 + nrneg][1] = cat;
            bitcode[32767 + nrneg][0] = nrupper - 1 + nrneg;
          }
          nrlower <<= 1;
          nrupper <<= 1;
        }
      }
      function initRGBYUVTable() {
        for (var i = 0; i < 256; i++) {
          RGB_YUV_TABLE[i] = 19595 * i;
          RGB_YUV_TABLE[i + 256 >> 0] = 38470 * i;
          RGB_YUV_TABLE[i + 512 >> 0] = 7471 * i + 32768;
          RGB_YUV_TABLE[i + 768 >> 0] = -11059 * i;
          RGB_YUV_TABLE[i + 1024 >> 0] = -21709 * i;
          RGB_YUV_TABLE[i + 1280 >> 0] = 32768 * i + 8421375;
          RGB_YUV_TABLE[i + 1536 >> 0] = -27439 * i;
          RGB_YUV_TABLE[i + 1792 >> 0] = -5329 * i;
        }
      }
      function writeBits(bs) {
        var value = bs[0];
        var posval = bs[1] - 1;
        while (posval >= 0) {
          if (value & 1 << posval) {
            bytenew |= 1 << bytepos;
          }
          posval--;
          bytepos--;
          if (bytepos < 0) {
            if (bytenew == 255) {
              writeByte(255);
              writeByte(0);
            } else {
              writeByte(bytenew);
            }
            bytepos = 7;
            bytenew = 0;
          }
        }
      }
      function writeByte(value) {
        byteout.push(value);
      }
      function writeWord(value) {
        writeByte(value >> 8 & 255);
        writeByte(value & 255);
      }
      function fDCTQuant(data, fdtbl) {
        var d0, d1, d2, d3, d4, d5, d6, d7;
        var dataOff = 0;
        var i;
        var I8 = 8;
        var I64 = 64;
        for (i = 0; i < I8; ++i) {
          d0 = data[dataOff];
          d1 = data[dataOff + 1];
          d2 = data[dataOff + 2];
          d3 = data[dataOff + 3];
          d4 = data[dataOff + 4];
          d5 = data[dataOff + 5];
          d6 = data[dataOff + 6];
          d7 = data[dataOff + 7];
          var tmp0 = d0 + d7;
          var tmp7 = d0 - d7;
          var tmp1 = d1 + d6;
          var tmp6 = d1 - d6;
          var tmp2 = d2 + d5;
          var tmp5 = d2 - d5;
          var tmp3 = d3 + d4;
          var tmp4 = d3 - d4;
          var tmp10 = tmp0 + tmp3;
          var tmp13 = tmp0 - tmp3;
          var tmp11 = tmp1 + tmp2;
          var tmp12 = tmp1 - tmp2;
          data[dataOff] = tmp10 + tmp11;
          data[dataOff + 4] = tmp10 - tmp11;
          var z1 = (tmp12 + tmp13) * 0.707106781;
          data[dataOff + 2] = tmp13 + z1;
          data[dataOff + 6] = tmp13 - z1;
          tmp10 = tmp4 + tmp5;
          tmp11 = tmp5 + tmp6;
          tmp12 = tmp6 + tmp7;
          var z5 = (tmp10 - tmp12) * 0.382683433;
          var z2 = 0.5411961 * tmp10 + z5;
          var z4 = 1.306562965 * tmp12 + z5;
          var z3 = tmp11 * 0.707106781;
          var z11 = tmp7 + z3;
          var z13 = tmp7 - z3;
          data[dataOff + 5] = z13 + z2;
          data[dataOff + 3] = z13 - z2;
          data[dataOff + 1] = z11 + z4;
          data[dataOff + 7] = z11 - z4;
          dataOff += 8;
        }
        dataOff = 0;
        for (i = 0; i < I8; ++i) {
          d0 = data[dataOff];
          d1 = data[dataOff + 8];
          d2 = data[dataOff + 16];
          d3 = data[dataOff + 24];
          d4 = data[dataOff + 32];
          d5 = data[dataOff + 40];
          d6 = data[dataOff + 48];
          d7 = data[dataOff + 56];
          var tmp0p2 = d0 + d7;
          var tmp7p2 = d0 - d7;
          var tmp1p2 = d1 + d6;
          var tmp6p2 = d1 - d6;
          var tmp2p2 = d2 + d5;
          var tmp5p2 = d2 - d5;
          var tmp3p2 = d3 + d4;
          var tmp4p2 = d3 - d4;
          var tmp10p2 = tmp0p2 + tmp3p2;
          var tmp13p2 = tmp0p2 - tmp3p2;
          var tmp11p2 = tmp1p2 + tmp2p2;
          var tmp12p2 = tmp1p2 - tmp2p2;
          data[dataOff] = tmp10p2 + tmp11p2;
          data[dataOff + 32] = tmp10p2 - tmp11p2;
          var z1p2 = (tmp12p2 + tmp13p2) * 0.707106781;
          data[dataOff + 16] = tmp13p2 + z1p2;
          data[dataOff + 48] = tmp13p2 - z1p2;
          tmp10p2 = tmp4p2 + tmp5p2;
          tmp11p2 = tmp5p2 + tmp6p2;
          tmp12p2 = tmp6p2 + tmp7p2;
          var z5p2 = (tmp10p2 - tmp12p2) * 0.382683433;
          var z2p2 = 0.5411961 * tmp10p2 + z5p2;
          var z4p2 = 1.306562965 * tmp12p2 + z5p2;
          var z3p2 = tmp11p2 * 0.707106781;
          var z11p2 = tmp7p2 + z3p2;
          var z13p2 = tmp7p2 - z3p2;
          data[dataOff + 40] = z13p2 + z2p2;
          data[dataOff + 24] = z13p2 - z2p2;
          data[dataOff + 8] = z11p2 + z4p2;
          data[dataOff + 56] = z11p2 - z4p2;
          dataOff++;
        }
        var fDCTQuant2;
        for (i = 0; i < I64; ++i) {
          fDCTQuant2 = data[i] * fdtbl[i];
          outputfDCTQuant[i] = fDCTQuant2 > 0 ? fDCTQuant2 + 0.5 | 0 : fDCTQuant2 - 0.5 | 0;
        }
        return outputfDCTQuant;
      }
      function writeAPP0() {
        writeWord(65504);
        writeWord(16);
        writeByte(74);
        writeByte(70);
        writeByte(73);
        writeByte(70);
        writeByte(0);
        writeByte(1);
        writeByte(1);
        writeByte(0);
        writeWord(1);
        writeWord(1);
        writeByte(0);
        writeByte(0);
      }
      function writeAPP1(exifBuffer) {
        if (!exifBuffer) return;
        writeWord(65505);
        if (exifBuffer[0] === 69 && exifBuffer[1] === 120 && exifBuffer[2] === 105 && exifBuffer[3] === 102) {
          writeWord(exifBuffer.length + 2);
        } else {
          writeWord(exifBuffer.length + 5 + 2);
          writeByte(69);
          writeByte(120);
          writeByte(105);
          writeByte(102);
          writeByte(0);
        }
        for (var i = 0; i < exifBuffer.length; i++) {
          writeByte(exifBuffer[i]);
        }
      }
      function writeSOF0(width, height) {
        writeWord(65472);
        writeWord(17);
        writeByte(8);
        writeWord(height);
        writeWord(width);
        writeByte(3);
        writeByte(1);
        writeByte(17);
        writeByte(0);
        writeByte(2);
        writeByte(17);
        writeByte(1);
        writeByte(3);
        writeByte(17);
        writeByte(1);
      }
      function writeDQT() {
        writeWord(65499);
        writeWord(132);
        writeByte(0);
        for (var i = 0; i < 64; i++) {
          writeByte(YTable[i]);
        }
        writeByte(1);
        for (var j = 0; j < 64; j++) {
          writeByte(UVTable[j]);
        }
      }
      function writeDHT() {
        writeWord(65476);
        writeWord(418);
        writeByte(0);
        for (var i = 0; i < 16; i++) {
          writeByte(std_dc_luminance_nrcodes[i + 1]);
        }
        for (var j = 0; j <= 11; j++) {
          writeByte(std_dc_luminance_values[j]);
        }
        writeByte(16);
        for (var k = 0; k < 16; k++) {
          writeByte(std_ac_luminance_nrcodes[k + 1]);
        }
        for (var l = 0; l <= 161; l++) {
          writeByte(std_ac_luminance_values[l]);
        }
        writeByte(1);
        for (var m = 0; m < 16; m++) {
          writeByte(std_dc_chrominance_nrcodes[m + 1]);
        }
        for (var n = 0; n <= 11; n++) {
          writeByte(std_dc_chrominance_values[n]);
        }
        writeByte(17);
        for (var o = 0; o < 16; o++) {
          writeByte(std_ac_chrominance_nrcodes[o + 1]);
        }
        for (var p = 0; p <= 161; p++) {
          writeByte(std_ac_chrominance_values[p]);
        }
      }
      function writeCOM(comments) {
        if (typeof comments === "undefined" || comments.constructor !== Array) return;
        comments.forEach((e) => {
          if (typeof e !== "string") return;
          writeWord(65534);
          var l = e.length;
          writeWord(l + 2);
          var i;
          for (i = 0; i < l; i++)
            writeByte(e.charCodeAt(i));
        });
      }
      function writeSOS() {
        writeWord(65498);
        writeWord(12);
        writeByte(3);
        writeByte(1);
        writeByte(0);
        writeByte(2);
        writeByte(17);
        writeByte(3);
        writeByte(17);
        writeByte(0);
        writeByte(63);
        writeByte(0);
      }
      function processDU(CDU, fdtbl, DC, HTDC, HTAC) {
        var EOB = HTAC[0];
        var M16zeroes = HTAC[240];
        var pos;
        var I16 = 16;
        var I63 = 63;
        var I64 = 64;
        var DU_DCT = fDCTQuant(CDU, fdtbl);
        for (var j = 0; j < I64; ++j) {
          DU[ZigZag[j]] = DU_DCT[j];
        }
        var Diff = DU[0] - DC;
        DC = DU[0];
        if (Diff == 0) {
          writeBits(HTDC[0]);
        } else {
          pos = 32767 + Diff;
          writeBits(HTDC[category[pos]]);
          writeBits(bitcode[pos]);
        }
        var end0pos = 63;
        for (; end0pos > 0 && DU[end0pos] == 0; end0pos--) {
        }
        ;
        if (end0pos == 0) {
          writeBits(EOB);
          return DC;
        }
        var i = 1;
        var lng;
        while (i <= end0pos) {
          var startpos = i;
          for (; DU[i] == 0 && i <= end0pos; ++i) {
          }
          var nrzeroes = i - startpos;
          if (nrzeroes >= I16) {
            lng = nrzeroes >> 4;
            for (var nrmarker = 1; nrmarker <= lng; ++nrmarker)
              writeBits(M16zeroes);
            nrzeroes = nrzeroes & 15;
          }
          pos = 32767 + DU[i];
          writeBits(HTAC[(nrzeroes << 4) + category[pos]]);
          writeBits(bitcode[pos]);
          i++;
        }
        if (end0pos != I63) {
          writeBits(EOB);
        }
        return DC;
      }
      function initCharLookupTable() {
        var sfcc = String.fromCharCode;
        for (var i = 0; i < 256; i++) {
          clt[i] = sfcc(i);
        }
      }
      this.encode = function(image, quality2) {
        var time_start = (/* @__PURE__ */ new Date()).getTime();
        if (quality2) setQuality(quality2);
        byteout = new Array();
        bytenew = 0;
        bytepos = 7;
        writeWord(65496);
        writeAPP0();
        writeCOM(image.comments);
        writeAPP1(image.exifBuffer);
        writeDQT();
        writeSOF0(image.width, image.height);
        writeDHT();
        writeSOS();
        var DCY = 0;
        var DCU = 0;
        var DCV = 0;
        bytenew = 0;
        bytepos = 7;
        this.encode.displayName = "_encode_";
        var imageData = image.data;
        var width = image.width;
        var height = image.height;
        var quadWidth = width * 4;
        var tripleWidth = width * 3;
        var x, y = 0;
        var r, g, b;
        var start, p, col, row, pos;
        while (y < height) {
          x = 0;
          while (x < quadWidth) {
            start = quadWidth * y + x;
            p = start;
            col = -1;
            row = 0;
            for (pos = 0; pos < 64; pos++) {
              row = pos >> 3;
              col = (pos & 7) * 4;
              p = start + row * quadWidth + col;
              if (y + row >= height) {
                p -= quadWidth * (y + 1 + row - height);
              }
              if (x + col >= quadWidth) {
                p -= x + col - quadWidth + 4;
              }
              r = imageData[p++];
              g = imageData[p++];
              b = imageData[p++];
              YDU[pos] = (RGB_YUV_TABLE[r] + RGB_YUV_TABLE[g + 256 >> 0] + RGB_YUV_TABLE[b + 512 >> 0] >> 16) - 128;
              UDU[pos] = (RGB_YUV_TABLE[r + 768 >> 0] + RGB_YUV_TABLE[g + 1024 >> 0] + RGB_YUV_TABLE[b + 1280 >> 0] >> 16) - 128;
              VDU[pos] = (RGB_YUV_TABLE[r + 1280 >> 0] + RGB_YUV_TABLE[g + 1536 >> 0] + RGB_YUV_TABLE[b + 1792 >> 0] >> 16) - 128;
            }
            DCY = processDU(YDU, fdtbl_Y, DCY, YDC_HT, YAC_HT);
            DCU = processDU(UDU, fdtbl_UV, DCU, UVDC_HT, UVAC_HT);
            DCV = processDU(VDU, fdtbl_UV, DCV, UVDC_HT, UVAC_HT);
            x += 32;
          }
          y += 8;
        }
        if (bytepos >= 0) {
          var fillbits = [];
          fillbits[1] = bytepos + 1;
          fillbits[0] = (1 << bytepos + 1) - 1;
          writeBits(fillbits);
        }
        writeWord(65497);
        if (typeof module === "undefined") return new Uint8Array(byteout);
        return Buffer.from(byteout);
        var jpegDataUri = "data:image/jpeg;base64," + btoa(byteout.join(""));
        byteout = [];
        var duration = (/* @__PURE__ */ new Date()).getTime() - time_start;
        return jpegDataUri;
      };
      function setQuality(quality2) {
        if (quality2 <= 0) {
          quality2 = 1;
        }
        if (quality2 > 100) {
          quality2 = 100;
        }
        if (currentQuality == quality2) return;
        var sf = 0;
        if (quality2 < 50) {
          sf = Math.floor(5e3 / quality2);
        } else {
          sf = Math.floor(200 - quality2 * 2);
        }
        initQuantTables(sf);
        currentQuality = quality2;
      }
      function init() {
        var time_start = (/* @__PURE__ */ new Date()).getTime();
        if (!quality) quality = 50;
        initCharLookupTable();
        initHuffmanTbl();
        initCategoryNumber();
        initRGBYUVTable();
        setQuality(quality);
        var duration = (/* @__PURE__ */ new Date()).getTime() - time_start;
      }
      init();
    }
    if (typeof module !== "undefined") {
      module.exports = encode;
    } else if (typeof window !== "undefined") {
      window["jpeg-js"] = window["jpeg-js"] || {};
      window["jpeg-js"].encode = encode;
    }
    function encode(imgData, qu) {
      if (typeof qu === "undefined") qu = 50;
      var encoder = new JPEGEncoder(qu);
      var data = encoder.encode(imgData, qu);
      return {
        data,
        width: imgData.width,
        height: imgData.height
      };
    }
  }
});

// node_modules/jpeg-js/lib/decoder.js
var require_decoder = __commonJS({
  "node_modules/jpeg-js/lib/decoder.js"(exports, module) {
    var JpegImage = (function jpegImage() {
      "use strict";
      var dctZigZag = new Int32Array([
        0,
        1,
        8,
        16,
        9,
        2,
        3,
        10,
        17,
        24,
        32,
        25,
        18,
        11,
        4,
        5,
        12,
        19,
        26,
        33,
        40,
        48,
        41,
        34,
        27,
        20,
        13,
        6,
        7,
        14,
        21,
        28,
        35,
        42,
        49,
        56,
        57,
        50,
        43,
        36,
        29,
        22,
        15,
        23,
        30,
        37,
        44,
        51,
        58,
        59,
        52,
        45,
        38,
        31,
        39,
        46,
        53,
        60,
        61,
        54,
        47,
        55,
        62,
        63
      ]);
      var dctCos1 = 4017;
      var dctSin1 = 799;
      var dctCos3 = 3406;
      var dctSin3 = 2276;
      var dctCos6 = 1567;
      var dctSin6 = 3784;
      var dctSqrt2 = 5793;
      var dctSqrt1d2 = 2896;
      function constructor() {
      }
      function buildHuffmanTable(codeLengths, values) {
        var k = 0, code = [], i, j, length = 16;
        while (length > 0 && !codeLengths[length - 1])
          length--;
        code.push({ children: [], index: 0 });
        var p = code[0], q;
        for (i = 0; i < length; i++) {
          for (j = 0; j < codeLengths[i]; j++) {
            p = code.pop();
            p.children[p.index] = values[k];
            while (p.index > 0) {
              if (code.length === 0)
                throw new Error("Could not recreate Huffman Table");
              p = code.pop();
            }
            p.index++;
            code.push(p);
            while (code.length <= i) {
              code.push(q = { children: [], index: 0 });
              p.children[p.index] = q.children;
              p = q;
            }
            k++;
          }
          if (i + 1 < length) {
            code.push(q = { children: [], index: 0 });
            p.children[p.index] = q.children;
            p = q;
          }
        }
        return code[0].children;
      }
      function decodeScan(data, offset, frame, components, resetInterval, spectralStart, spectralEnd, successivePrev, successive, opts) {
        var precision = frame.precision;
        var samplesPerLine = frame.samplesPerLine;
        var scanLines = frame.scanLines;
        var mcusPerLine = frame.mcusPerLine;
        var progressive = frame.progressive;
        var maxH = frame.maxH, maxV = frame.maxV;
        var startOffset = offset, bitsData = 0, bitsCount = 0;
        function readBit() {
          if (bitsCount > 0) {
            bitsCount--;
            return bitsData >> bitsCount & 1;
          }
          bitsData = data[offset++];
          if (bitsData == 255) {
            var nextByte = data[offset++];
            if (nextByte) {
              throw new Error("unexpected marker: " + (bitsData << 8 | nextByte).toString(16));
            }
          }
          bitsCount = 7;
          return bitsData >>> 7;
        }
        function decodeHuffman(tree) {
          var node = tree, bit;
          while ((bit = readBit()) !== null) {
            node = node[bit];
            if (typeof node === "number")
              return node;
            if (typeof node !== "object")
              throw new Error("invalid huffman sequence");
          }
          return null;
        }
        function receive(length) {
          var n2 = 0;
          while (length > 0) {
            var bit = readBit();
            if (bit === null) return;
            n2 = n2 << 1 | bit;
            length--;
          }
          return n2;
        }
        function receiveAndExtend(length) {
          var n2 = receive(length);
          if (n2 >= 1 << length - 1)
            return n2;
          return n2 + (-1 << length) + 1;
        }
        function decodeBaseline(component2, zz) {
          var t = decodeHuffman(component2.huffmanTableDC);
          var diff = t === 0 ? 0 : receiveAndExtend(t);
          zz[0] = component2.pred += diff;
          var k2 = 1;
          while (k2 < 64) {
            var rs = decodeHuffman(component2.huffmanTableAC);
            var s = rs & 15, r = rs >> 4;
            if (s === 0) {
              if (r < 15)
                break;
              k2 += 16;
              continue;
            }
            k2 += r;
            var z = dctZigZag[k2];
            zz[z] = receiveAndExtend(s);
            k2++;
          }
        }
        function decodeDCFirst(component2, zz) {
          var t = decodeHuffman(component2.huffmanTableDC);
          var diff = t === 0 ? 0 : receiveAndExtend(t) << successive;
          zz[0] = component2.pred += diff;
        }
        function decodeDCSuccessive(component2, zz) {
          zz[0] |= readBit() << successive;
        }
        var eobrun = 0;
        function decodeACFirst(component2, zz) {
          if (eobrun > 0) {
            eobrun--;
            return;
          }
          var k2 = spectralStart, e = spectralEnd;
          while (k2 <= e) {
            var rs = decodeHuffman(component2.huffmanTableAC);
            var s = rs & 15, r = rs >> 4;
            if (s === 0) {
              if (r < 15) {
                eobrun = receive(r) + (1 << r) - 1;
                break;
              }
              k2 += 16;
              continue;
            }
            k2 += r;
            var z = dctZigZag[k2];
            zz[z] = receiveAndExtend(s) * (1 << successive);
            k2++;
          }
        }
        var successiveACState = 0, successiveACNextValue;
        function decodeACSuccessive(component2, zz) {
          var k2 = spectralStart, e = spectralEnd, r = 0;
          while (k2 <= e) {
            var z = dctZigZag[k2];
            var direction = zz[z] < 0 ? -1 : 1;
            switch (successiveACState) {
              case 0:
                var rs = decodeHuffman(component2.huffmanTableAC);
                var s = rs & 15, r = rs >> 4;
                if (s === 0) {
                  if (r < 15) {
                    eobrun = receive(r) + (1 << r);
                    successiveACState = 4;
                  } else {
                    r = 16;
                    successiveACState = 1;
                  }
                } else {
                  if (s !== 1)
                    throw new Error("invalid ACn encoding");
                  successiveACNextValue = receiveAndExtend(s);
                  successiveACState = r ? 2 : 3;
                }
                continue;
              case 1:
              // skipping r zero items
              case 2:
                if (zz[z])
                  zz[z] += (readBit() << successive) * direction;
                else {
                  r--;
                  if (r === 0)
                    successiveACState = successiveACState == 2 ? 3 : 0;
                }
                break;
              case 3:
                if (zz[z])
                  zz[z] += (readBit() << successive) * direction;
                else {
                  zz[z] = successiveACNextValue << successive;
                  successiveACState = 0;
                }
                break;
              case 4:
                if (zz[z])
                  zz[z] += (readBit() << successive) * direction;
                break;
            }
            k2++;
          }
          if (successiveACState === 4) {
            eobrun--;
            if (eobrun === 0)
              successiveACState = 0;
          }
        }
        function decodeMcu(component2, decode2, mcu2, row, col) {
          var mcuRow = mcu2 / mcusPerLine | 0;
          var mcuCol = mcu2 % mcusPerLine;
          var blockRow = mcuRow * component2.v + row;
          var blockCol = mcuCol * component2.h + col;
          if (component2.blocks[blockRow] === void 0 && opts.tolerantDecoding)
            return;
          decode2(component2, component2.blocks[blockRow][blockCol]);
        }
        function decodeBlock(component2, decode2, mcu2) {
          var blockRow = mcu2 / component2.blocksPerLine | 0;
          var blockCol = mcu2 % component2.blocksPerLine;
          if (component2.blocks[blockRow] === void 0 && opts.tolerantDecoding)
            return;
          decode2(component2, component2.blocks[blockRow][blockCol]);
        }
        var componentsLength = components.length;
        var component, i, j, k, n;
        var decodeFn;
        if (progressive) {
          if (spectralStart === 0)
            decodeFn = successivePrev === 0 ? decodeDCFirst : decodeDCSuccessive;
          else
            decodeFn = successivePrev === 0 ? decodeACFirst : decodeACSuccessive;
        } else {
          decodeFn = decodeBaseline;
        }
        var mcu = 0, marker;
        var mcuExpected;
        if (componentsLength == 1) {
          mcuExpected = components[0].blocksPerLine * components[0].blocksPerColumn;
        } else {
          mcuExpected = mcusPerLine * frame.mcusPerColumn;
        }
        if (!resetInterval) resetInterval = mcuExpected;
        var h, v;
        while (mcu < mcuExpected) {
          for (i = 0; i < componentsLength; i++)
            components[i].pred = 0;
          eobrun = 0;
          if (componentsLength == 1) {
            component = components[0];
            for (n = 0; n < resetInterval; n++) {
              decodeBlock(component, decodeFn, mcu);
              mcu++;
            }
          } else {
            for (n = 0; n < resetInterval; n++) {
              for (i = 0; i < componentsLength; i++) {
                component = components[i];
                h = component.h;
                v = component.v;
                for (j = 0; j < v; j++) {
                  for (k = 0; k < h; k++) {
                    decodeMcu(component, decodeFn, mcu, j, k);
                  }
                }
              }
              mcu++;
              if (mcu === mcuExpected) break;
            }
          }
          if (mcu === mcuExpected) {
            do {
              if (data[offset] === 255) {
                if (data[offset + 1] !== 0) {
                  break;
                }
              }
              offset += 1;
            } while (offset < data.length - 2);
          }
          bitsCount = 0;
          marker = data[offset] << 8 | data[offset + 1];
          if (marker < 65280) {
            throw new Error("marker was not found");
          }
          if (marker >= 65488 && marker <= 65495) {
            offset += 2;
          } else
            break;
        }
        return offset - startOffset;
      }
      function buildComponentData(frame, component) {
        var lines = [];
        var blocksPerLine = component.blocksPerLine;
        var blocksPerColumn = component.blocksPerColumn;
        var samplesPerLine = blocksPerLine << 3;
        var R = new Int32Array(64), r = new Uint8Array(64);
        function quantizeAndInverse(zz, dataOut, dataIn) {
          var qt = component.quantizationTable;
          var v0, v1, v2, v3, v4, v5, v6, v7, t;
          var p = dataIn;
          var i2;
          for (i2 = 0; i2 < 64; i2++)
            p[i2] = zz[i2] * qt[i2];
          for (i2 = 0; i2 < 8; ++i2) {
            var row = 8 * i2;
            if (p[1 + row] == 0 && p[2 + row] == 0 && p[3 + row] == 0 && p[4 + row] == 0 && p[5 + row] == 0 && p[6 + row] == 0 && p[7 + row] == 0) {
              t = dctSqrt2 * p[0 + row] + 512 >> 10;
              p[0 + row] = t;
              p[1 + row] = t;
              p[2 + row] = t;
              p[3 + row] = t;
              p[4 + row] = t;
              p[5 + row] = t;
              p[6 + row] = t;
              p[7 + row] = t;
              continue;
            }
            v0 = dctSqrt2 * p[0 + row] + 128 >> 8;
            v1 = dctSqrt2 * p[4 + row] + 128 >> 8;
            v2 = p[2 + row];
            v3 = p[6 + row];
            v4 = dctSqrt1d2 * (p[1 + row] - p[7 + row]) + 128 >> 8;
            v7 = dctSqrt1d2 * (p[1 + row] + p[7 + row]) + 128 >> 8;
            v5 = p[3 + row] << 4;
            v6 = p[5 + row] << 4;
            t = v0 - v1 + 1 >> 1;
            v0 = v0 + v1 + 1 >> 1;
            v1 = t;
            t = v2 * dctSin6 + v3 * dctCos6 + 128 >> 8;
            v2 = v2 * dctCos6 - v3 * dctSin6 + 128 >> 8;
            v3 = t;
            t = v4 - v6 + 1 >> 1;
            v4 = v4 + v6 + 1 >> 1;
            v6 = t;
            t = v7 + v5 + 1 >> 1;
            v5 = v7 - v5 + 1 >> 1;
            v7 = t;
            t = v0 - v3 + 1 >> 1;
            v0 = v0 + v3 + 1 >> 1;
            v3 = t;
            t = v1 - v2 + 1 >> 1;
            v1 = v1 + v2 + 1 >> 1;
            v2 = t;
            t = v4 * dctSin3 + v7 * dctCos3 + 2048 >> 12;
            v4 = v4 * dctCos3 - v7 * dctSin3 + 2048 >> 12;
            v7 = t;
            t = v5 * dctSin1 + v6 * dctCos1 + 2048 >> 12;
            v5 = v5 * dctCos1 - v6 * dctSin1 + 2048 >> 12;
            v6 = t;
            p[0 + row] = v0 + v7;
            p[7 + row] = v0 - v7;
            p[1 + row] = v1 + v6;
            p[6 + row] = v1 - v6;
            p[2 + row] = v2 + v5;
            p[5 + row] = v2 - v5;
            p[3 + row] = v3 + v4;
            p[4 + row] = v3 - v4;
          }
          for (i2 = 0; i2 < 8; ++i2) {
            var col = i2;
            if (p[1 * 8 + col] == 0 && p[2 * 8 + col] == 0 && p[3 * 8 + col] == 0 && p[4 * 8 + col] == 0 && p[5 * 8 + col] == 0 && p[6 * 8 + col] == 0 && p[7 * 8 + col] == 0) {
              t = dctSqrt2 * dataIn[i2 + 0] + 8192 >> 14;
              p[0 * 8 + col] = t;
              p[1 * 8 + col] = t;
              p[2 * 8 + col] = t;
              p[3 * 8 + col] = t;
              p[4 * 8 + col] = t;
              p[5 * 8 + col] = t;
              p[6 * 8 + col] = t;
              p[7 * 8 + col] = t;
              continue;
            }
            v0 = dctSqrt2 * p[0 * 8 + col] + 2048 >> 12;
            v1 = dctSqrt2 * p[4 * 8 + col] + 2048 >> 12;
            v2 = p[2 * 8 + col];
            v3 = p[6 * 8 + col];
            v4 = dctSqrt1d2 * (p[1 * 8 + col] - p[7 * 8 + col]) + 2048 >> 12;
            v7 = dctSqrt1d2 * (p[1 * 8 + col] + p[7 * 8 + col]) + 2048 >> 12;
            v5 = p[3 * 8 + col];
            v6 = p[5 * 8 + col];
            t = v0 - v1 + 1 >> 1;
            v0 = v0 + v1 + 1 >> 1;
            v1 = t;
            t = v2 * dctSin6 + v3 * dctCos6 + 2048 >> 12;
            v2 = v2 * dctCos6 - v3 * dctSin6 + 2048 >> 12;
            v3 = t;
            t = v4 - v6 + 1 >> 1;
            v4 = v4 + v6 + 1 >> 1;
            v6 = t;
            t = v7 + v5 + 1 >> 1;
            v5 = v7 - v5 + 1 >> 1;
            v7 = t;
            t = v0 - v3 + 1 >> 1;
            v0 = v0 + v3 + 1 >> 1;
            v3 = t;
            t = v1 - v2 + 1 >> 1;
            v1 = v1 + v2 + 1 >> 1;
            v2 = t;
            t = v4 * dctSin3 + v7 * dctCos3 + 2048 >> 12;
            v4 = v4 * dctCos3 - v7 * dctSin3 + 2048 >> 12;
            v7 = t;
            t = v5 * dctSin1 + v6 * dctCos1 + 2048 >> 12;
            v5 = v5 * dctCos1 - v6 * dctSin1 + 2048 >> 12;
            v6 = t;
            p[0 * 8 + col] = v0 + v7;
            p[7 * 8 + col] = v0 - v7;
            p[1 * 8 + col] = v1 + v6;
            p[6 * 8 + col] = v1 - v6;
            p[2 * 8 + col] = v2 + v5;
            p[5 * 8 + col] = v2 - v5;
            p[3 * 8 + col] = v3 + v4;
            p[4 * 8 + col] = v3 - v4;
          }
          for (i2 = 0; i2 < 64; ++i2) {
            var sample2 = 128 + (p[i2] + 8 >> 4);
            dataOut[i2] = sample2 < 0 ? 0 : sample2 > 255 ? 255 : sample2;
          }
        }
        requestMemoryAllocation(samplesPerLine * blocksPerColumn * 8);
        var i, j;
        for (var blockRow = 0; blockRow < blocksPerColumn; blockRow++) {
          var scanLine = blockRow << 3;
          for (i = 0; i < 8; i++)
            lines.push(new Uint8Array(samplesPerLine));
          for (var blockCol = 0; blockCol < blocksPerLine; blockCol++) {
            quantizeAndInverse(component.blocks[blockRow][blockCol], r, R);
            var offset = 0, sample = blockCol << 3;
            for (j = 0; j < 8; j++) {
              var line = lines[scanLine + j];
              for (i = 0; i < 8; i++)
                line[sample + i] = r[offset++];
            }
          }
        }
        return lines;
      }
      function clampTo8bit(a) {
        return a < 0 ? 0 : a > 255 ? 255 : a;
      }
      constructor.prototype = {
        load: function load(path3) {
          var xhr = new XMLHttpRequest();
          xhr.open("GET", path3, true);
          xhr.responseType = "arraybuffer";
          xhr.onload = (function() {
            var data = new Uint8Array(xhr.response || xhr.mozResponseArrayBuffer);
            this.parse(data);
            if (this.onload)
              this.onload();
          }).bind(this);
          xhr.send(null);
        },
        parse: function parse(data) {
          var maxResolutionInPixels = this.opts.maxResolutionInMP * 1e3 * 1e3;
          var offset = 0, length = data.length;
          function readUint16() {
            var value = data[offset] << 8 | data[offset + 1];
            offset += 2;
            return value;
          }
          function readDataBlock() {
            var length2 = readUint16();
            var array = data.subarray(offset, offset + length2 - 2);
            offset += array.length;
            return array;
          }
          function prepareComponents(frame2) {
            var maxH2 = 1, maxV2 = 1;
            var component2, componentId2;
            for (componentId2 in frame2.components) {
              if (frame2.components.hasOwnProperty(componentId2)) {
                component2 = frame2.components[componentId2];
                if (maxH2 < component2.h) maxH2 = component2.h;
                if (maxV2 < component2.v) maxV2 = component2.v;
              }
            }
            var mcusPerLine = Math.ceil(frame2.samplesPerLine / 8 / maxH2);
            var mcusPerColumn = Math.ceil(frame2.scanLines / 8 / maxV2);
            for (componentId2 in frame2.components) {
              if (frame2.components.hasOwnProperty(componentId2)) {
                component2 = frame2.components[componentId2];
                var blocksPerLine = Math.ceil(Math.ceil(frame2.samplesPerLine / 8) * component2.h / maxH2);
                var blocksPerColumn = Math.ceil(Math.ceil(frame2.scanLines / 8) * component2.v / maxV2);
                var blocksPerLineForMcu = mcusPerLine * component2.h;
                var blocksPerColumnForMcu = mcusPerColumn * component2.v;
                var blocksToAllocate = blocksPerColumnForMcu * blocksPerLineForMcu;
                var blocks = [];
                requestMemoryAllocation(blocksToAllocate * 256);
                for (var i2 = 0; i2 < blocksPerColumnForMcu; i2++) {
                  var row = [];
                  for (var j2 = 0; j2 < blocksPerLineForMcu; j2++)
                    row.push(new Int32Array(64));
                  blocks.push(row);
                }
                component2.blocksPerLine = blocksPerLine;
                component2.blocksPerColumn = blocksPerColumn;
                component2.blocks = blocks;
              }
            }
            frame2.maxH = maxH2;
            frame2.maxV = maxV2;
            frame2.mcusPerLine = mcusPerLine;
            frame2.mcusPerColumn = mcusPerColumn;
          }
          var jfif = null;
          var adobe = null;
          var pixels = null;
          var frame, resetInterval;
          var quantizationTables = [], frames = [];
          var huffmanTablesAC = [], huffmanTablesDC = [];
          var fileMarker = readUint16();
          var malformedDataOffset = -1;
          this.comments = [];
          if (fileMarker != 65496) {
            throw new Error("SOI not found");
          }
          fileMarker = readUint16();
          while (fileMarker != 65497) {
            var i, j, l;
            switch (fileMarker) {
              case 65280:
                break;
              case 65504:
              // APP0 (Application Specific)
              case 65505:
              // APP1
              case 65506:
              // APP2
              case 65507:
              // APP3
              case 65508:
              // APP4
              case 65509:
              // APP5
              case 65510:
              // APP6
              case 65511:
              // APP7
              case 65512:
              // APP8
              case 65513:
              // APP9
              case 65514:
              // APP10
              case 65515:
              // APP11
              case 65516:
              // APP12
              case 65517:
              // APP13
              case 65518:
              // APP14
              case 65519:
              // APP15
              case 65534:
                var appData = readDataBlock();
                if (fileMarker === 65534) {
                  var comment = String.fromCharCode.apply(null, appData);
                  this.comments.push(comment);
                }
                if (fileMarker === 65504) {
                  if (appData[0] === 74 && appData[1] === 70 && appData[2] === 73 && appData[3] === 70 && appData[4] === 0) {
                    jfif = {
                      version: { major: appData[5], minor: appData[6] },
                      densityUnits: appData[7],
                      xDensity: appData[8] << 8 | appData[9],
                      yDensity: appData[10] << 8 | appData[11],
                      thumbWidth: appData[12],
                      thumbHeight: appData[13],
                      thumbData: appData.subarray(14, 14 + 3 * appData[12] * appData[13])
                    };
                  }
                }
                if (fileMarker === 65505) {
                  if (appData[0] === 69 && appData[1] === 120 && appData[2] === 105 && appData[3] === 102 && appData[4] === 0) {
                    this.exifBuffer = appData.subarray(5, appData.length);
                  }
                }
                if (fileMarker === 65518) {
                  if (appData[0] === 65 && appData[1] === 100 && appData[2] === 111 && appData[3] === 98 && appData[4] === 101 && appData[5] === 0) {
                    adobe = {
                      version: appData[6],
                      flags0: appData[7] << 8 | appData[8],
                      flags1: appData[9] << 8 | appData[10],
                      transformCode: appData[11]
                    };
                  }
                }
                break;
              case 65499:
                var quantizationTablesLength = readUint16();
                var quantizationTablesEnd = quantizationTablesLength + offset - 2;
                while (offset < quantizationTablesEnd) {
                  var quantizationTableSpec = data[offset++];
                  requestMemoryAllocation(64 * 4);
                  var tableData = new Int32Array(64);
                  if (quantizationTableSpec >> 4 === 0) {
                    for (j = 0; j < 64; j++) {
                      var z = dctZigZag[j];
                      tableData[z] = data[offset++];
                    }
                  } else if (quantizationTableSpec >> 4 === 1) {
                    for (j = 0; j < 64; j++) {
                      var z = dctZigZag[j];
                      tableData[z] = readUint16();
                    }
                  } else
                    throw new Error("DQT: invalid table spec");
                  quantizationTables[quantizationTableSpec & 15] = tableData;
                }
                break;
              case 65472:
              // SOF0 (Start of Frame, Baseline DCT)
              case 65473:
              // SOF1 (Start of Frame, Extended DCT)
              case 65474:
                readUint16();
                frame = {};
                frame.extended = fileMarker === 65473;
                frame.progressive = fileMarker === 65474;
                frame.precision = data[offset++];
                frame.scanLines = readUint16();
                frame.samplesPerLine = readUint16();
                frame.components = {};
                frame.componentsOrder = [];
                var pixelsInFrame = frame.scanLines * frame.samplesPerLine;
                if (pixelsInFrame > maxResolutionInPixels) {
                  var exceededAmount = Math.ceil((pixelsInFrame - maxResolutionInPixels) / 1e6);
                  throw new Error(`maxResolutionInMP limit exceeded by ${exceededAmount}MP`);
                }
                var componentsCount = data[offset++], componentId;
                var maxH = 0, maxV = 0;
                for (i = 0; i < componentsCount; i++) {
                  componentId = data[offset];
                  var h = data[offset + 1] >> 4;
                  var v = data[offset + 1] & 15;
                  var qId = data[offset + 2];
                  if (h <= 0 || v <= 0) {
                    throw new Error("Invalid sampling factor, expected values above 0");
                  }
                  frame.componentsOrder.push(componentId);
                  frame.components[componentId] = {
                    h,
                    v,
                    quantizationIdx: qId
                  };
                  offset += 3;
                }
                prepareComponents(frame);
                frames.push(frame);
                break;
              case 65476:
                var huffmanLength = readUint16();
                for (i = 2; i < huffmanLength; ) {
                  var huffmanTableSpec = data[offset++];
                  var codeLengths = new Uint8Array(16);
                  var codeLengthSum = 0;
                  for (j = 0; j < 16; j++, offset++) {
                    codeLengthSum += codeLengths[j] = data[offset];
                  }
                  requestMemoryAllocation(16 + codeLengthSum);
                  var huffmanValues = new Uint8Array(codeLengthSum);
                  for (j = 0; j < codeLengthSum; j++, offset++)
                    huffmanValues[j] = data[offset];
                  i += 17 + codeLengthSum;
                  (huffmanTableSpec >> 4 === 0 ? huffmanTablesDC : huffmanTablesAC)[huffmanTableSpec & 15] = buildHuffmanTable(codeLengths, huffmanValues);
                }
                break;
              case 65501:
                readUint16();
                resetInterval = readUint16();
                break;
              case 65500:
                readUint16();
                readUint16();
                break;
              case 65498:
                var scanLength = readUint16();
                var selectorsCount = data[offset++];
                var components = [], component;
                for (i = 0; i < selectorsCount; i++) {
                  component = frame.components[data[offset++]];
                  var tableSpec = data[offset++];
                  component.huffmanTableDC = huffmanTablesDC[tableSpec >> 4];
                  component.huffmanTableAC = huffmanTablesAC[tableSpec & 15];
                  components.push(component);
                }
                var spectralStart = data[offset++];
                var spectralEnd = data[offset++];
                var successiveApproximation = data[offset++];
                var processed = decodeScan(
                  data,
                  offset,
                  frame,
                  components,
                  resetInterval,
                  spectralStart,
                  spectralEnd,
                  successiveApproximation >> 4,
                  successiveApproximation & 15,
                  this.opts
                );
                offset += processed;
                break;
              case 65535:
                if (data[offset] !== 255) {
                  offset--;
                }
                break;
              default:
                if (data[offset - 3] == 255 && data[offset - 2] >= 192 && data[offset - 2] <= 254) {
                  offset -= 3;
                  break;
                } else if (fileMarker === 224 || fileMarker == 225) {
                  if (malformedDataOffset !== -1) {
                    throw new Error(`first unknown JPEG marker at offset ${malformedDataOffset.toString(16)}, second unknown JPEG marker ${fileMarker.toString(16)} at offset ${(offset - 1).toString(16)}`);
                  }
                  malformedDataOffset = offset - 1;
                  const nextOffset = readUint16();
                  if (data[offset + nextOffset - 2] === 255) {
                    offset += nextOffset - 2;
                    break;
                  }
                }
                throw new Error("unknown JPEG marker " + fileMarker.toString(16));
            }
            fileMarker = readUint16();
          }
          if (frames.length != 1)
            throw new Error("only single frame JPEGs supported");
          for (var i = 0; i < frames.length; i++) {
            var cp = frames[i].components;
            for (var j in cp) {
              cp[j].quantizationTable = quantizationTables[cp[j].quantizationIdx];
              delete cp[j].quantizationIdx;
            }
          }
          this.width = frame.samplesPerLine;
          this.height = frame.scanLines;
          this.jfif = jfif;
          this.adobe = adobe;
          this.components = [];
          for (var i = 0; i < frame.componentsOrder.length; i++) {
            var component = frame.components[frame.componentsOrder[i]];
            this.components.push({
              lines: buildComponentData(frame, component),
              scaleX: component.h / frame.maxH,
              scaleY: component.v / frame.maxV
            });
          }
        },
        getData: function getData(width, height) {
          var scaleX = this.width / width, scaleY = this.height / height;
          var component1, component2, component3, component4;
          var component1Line, component2Line, component3Line, component4Line;
          var x, y;
          var offset = 0;
          var Y, Cb, Cr, K, C, M, Ye, R, G, B;
          var colorTransform;
          var dataLength = width * height * this.components.length;
          requestMemoryAllocation(dataLength);
          var data = new Uint8Array(dataLength);
          switch (this.components.length) {
            case 1:
              component1 = this.components[0];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  Y = component1Line[0 | x * component1.scaleX * scaleX];
                  data[offset++] = Y;
                }
              }
              break;
            case 2:
              component1 = this.components[0];
              component2 = this.components[1];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                component2Line = component2.lines[0 | y * component2.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  Y = component1Line[0 | x * component1.scaleX * scaleX];
                  data[offset++] = Y;
                  Y = component2Line[0 | x * component2.scaleX * scaleX];
                  data[offset++] = Y;
                }
              }
              break;
            case 3:
              colorTransform = true;
              if (this.adobe && this.adobe.transformCode)
                colorTransform = true;
              else if (typeof this.opts.colorTransform !== "undefined")
                colorTransform = !!this.opts.colorTransform;
              component1 = this.components[0];
              component2 = this.components[1];
              component3 = this.components[2];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                component2Line = component2.lines[0 | y * component2.scaleY * scaleY];
                component3Line = component3.lines[0 | y * component3.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  if (!colorTransform) {
                    R = component1Line[0 | x * component1.scaleX * scaleX];
                    G = component2Line[0 | x * component2.scaleX * scaleX];
                    B = component3Line[0 | x * component3.scaleX * scaleX];
                  } else {
                    Y = component1Line[0 | x * component1.scaleX * scaleX];
                    Cb = component2Line[0 | x * component2.scaleX * scaleX];
                    Cr = component3Line[0 | x * component3.scaleX * scaleX];
                    R = clampTo8bit(Y + 1.402 * (Cr - 128));
                    G = clampTo8bit(Y - 0.3441363 * (Cb - 128) - 0.71413636 * (Cr - 128));
                    B = clampTo8bit(Y + 1.772 * (Cb - 128));
                  }
                  data[offset++] = R;
                  data[offset++] = G;
                  data[offset++] = B;
                }
              }
              break;
            case 4:
              if (!this.adobe)
                throw new Error("Unsupported color mode (4 components)");
              colorTransform = false;
              if (this.adobe && this.adobe.transformCode)
                colorTransform = true;
              else if (typeof this.opts.colorTransform !== "undefined")
                colorTransform = !!this.opts.colorTransform;
              component1 = this.components[0];
              component2 = this.components[1];
              component3 = this.components[2];
              component4 = this.components[3];
              for (y = 0; y < height; y++) {
                component1Line = component1.lines[0 | y * component1.scaleY * scaleY];
                component2Line = component2.lines[0 | y * component2.scaleY * scaleY];
                component3Line = component3.lines[0 | y * component3.scaleY * scaleY];
                component4Line = component4.lines[0 | y * component4.scaleY * scaleY];
                for (x = 0; x < width; x++) {
                  if (!colorTransform) {
                    C = component1Line[0 | x * component1.scaleX * scaleX];
                    M = component2Line[0 | x * component2.scaleX * scaleX];
                    Ye = component3Line[0 | x * component3.scaleX * scaleX];
                    K = component4Line[0 | x * component4.scaleX * scaleX];
                  } else {
                    Y = component1Line[0 | x * component1.scaleX * scaleX];
                    Cb = component2Line[0 | x * component2.scaleX * scaleX];
                    Cr = component3Line[0 | x * component3.scaleX * scaleX];
                    K = component4Line[0 | x * component4.scaleX * scaleX];
                    C = 255 - clampTo8bit(Y + 1.402 * (Cr - 128));
                    M = 255 - clampTo8bit(Y - 0.3441363 * (Cb - 128) - 0.71413636 * (Cr - 128));
                    Ye = 255 - clampTo8bit(Y + 1.772 * (Cb - 128));
                  }
                  data[offset++] = 255 - C;
                  data[offset++] = 255 - M;
                  data[offset++] = 255 - Ye;
                  data[offset++] = 255 - K;
                }
              }
              break;
            default:
              throw new Error("Unsupported color mode");
          }
          return data;
        },
        copyToImageData: function copyToImageData(imageData, formatAsRGBA) {
          var width = imageData.width, height = imageData.height;
          var imageDataArray = imageData.data;
          var data = this.getData(width, height);
          var i = 0, j = 0, x, y;
          var Y, K, C, M, R, G, B;
          switch (this.components.length) {
            case 1:
              for (y = 0; y < height; y++) {
                for (x = 0; x < width; x++) {
                  Y = data[i++];
                  imageDataArray[j++] = Y;
                  imageDataArray[j++] = Y;
                  imageDataArray[j++] = Y;
                  if (formatAsRGBA) {
                    imageDataArray[j++] = 255;
                  }
                }
              }
              break;
            case 3:
              for (y = 0; y < height; y++) {
                for (x = 0; x < width; x++) {
                  R = data[i++];
                  G = data[i++];
                  B = data[i++];
                  imageDataArray[j++] = R;
                  imageDataArray[j++] = G;
                  imageDataArray[j++] = B;
                  if (formatAsRGBA) {
                    imageDataArray[j++] = 255;
                  }
                }
              }
              break;
            case 4:
              for (y = 0; y < height; y++) {
                for (x = 0; x < width; x++) {
                  C = data[i++];
                  M = data[i++];
                  Y = data[i++];
                  K = data[i++];
                  R = 255 - clampTo8bit(C * (1 - K / 255) + K);
                  G = 255 - clampTo8bit(M * (1 - K / 255) + K);
                  B = 255 - clampTo8bit(Y * (1 - K / 255) + K);
                  imageDataArray[j++] = R;
                  imageDataArray[j++] = G;
                  imageDataArray[j++] = B;
                  if (formatAsRGBA) {
                    imageDataArray[j++] = 255;
                  }
                }
              }
              break;
            default:
              throw new Error("Unsupported color mode");
          }
        }
      };
      var totalBytesAllocated = 0;
      var maxMemoryUsageBytes = 0;
      function requestMemoryAllocation(increaseAmount = 0) {
        var totalMemoryImpactBytes = totalBytesAllocated + increaseAmount;
        if (totalMemoryImpactBytes > maxMemoryUsageBytes) {
          var exceededAmount = Math.ceil((totalMemoryImpactBytes - maxMemoryUsageBytes) / 1024 / 1024);
          throw new Error(`maxMemoryUsageInMB limit exceeded by at least ${exceededAmount}MB`);
        }
        totalBytesAllocated = totalMemoryImpactBytes;
      }
      constructor.resetMaxMemoryUsage = function(maxMemoryUsageBytes_) {
        totalBytesAllocated = 0;
        maxMemoryUsageBytes = maxMemoryUsageBytes_;
      };
      constructor.getBytesAllocated = function() {
        return totalBytesAllocated;
      };
      constructor.requestMemoryAllocation = requestMemoryAllocation;
      return constructor;
    })();
    if (typeof module !== "undefined") {
      module.exports = decode;
    } else if (typeof window !== "undefined") {
      window["jpeg-js"] = window["jpeg-js"] || {};
      window["jpeg-js"].decode = decode;
    }
    function decode(jpegData, userOpts = {}) {
      var defaultOpts = {
        // "undefined" means "Choose whether to transform colors based on the image’s color model."
        colorTransform: void 0,
        useTArray: false,
        formatAsRGBA: true,
        tolerantDecoding: true,
        maxResolutionInMP: 100,
        // Don't decode more than 100 megapixels
        maxMemoryUsageInMB: 512
        // Don't decode if memory footprint is more than 512MB
      };
      var opts = { ...defaultOpts, ...userOpts };
      var arr = new Uint8Array(jpegData);
      var decoder = new JpegImage();
      decoder.opts = opts;
      JpegImage.resetMaxMemoryUsage(opts.maxMemoryUsageInMB * 1024 * 1024);
      decoder.parse(arr);
      var channels = opts.formatAsRGBA ? 4 : 3;
      var bytesNeeded = decoder.width * decoder.height * channels;
      try {
        JpegImage.requestMemoryAllocation(bytesNeeded);
        var image = {
          width: decoder.width,
          height: decoder.height,
          exifBuffer: decoder.exifBuffer,
          data: opts.useTArray ? new Uint8Array(bytesNeeded) : Buffer.alloc(bytesNeeded)
        };
        if (decoder.comments.length > 0) {
          image["comments"] = decoder.comments;
        }
      } catch (err) {
        if (err instanceof RangeError) {
          throw new Error("Could not allocate enough memory for the image. Required: " + bytesNeeded);
        }
        if (err instanceof ReferenceError) {
          if (err.message === "Buffer is not defined") {
            throw new Error("Buffer is not globally defined in this environment. Consider setting useTArray to true");
          }
        }
        throw err;
      }
      decoder.copyToImageData(image, opts.formatAsRGBA);
      return image;
    }
  }
});

// node_modules/jpeg-js/index.js
var require_jpeg_js = __commonJS({
  "node_modules/jpeg-js/index.js"(exports, module) {
    var encode = require_encoder();
    var decode = require_decoder();
    module.exports = {
      encode,
      decode
    };
  }
});

// src/plugin/omrBridgeCli.ts
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import os2 from "node:os";
import path2 from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

// src/omr/classicalOmr.ts
var import_pngjs = __toESM(require_png(), 1);
var import_jpeg_js = __toESM(require_jpeg_js(), 1);

// src/data/instruments.ts
var COMMON_INSTRUMENTS = [
  // Tasten
  { name: "Klavier", abbreviation: "Klav.", canonicalGroup: "klavier", category: "Tasten", aliases: ["klav", "klav.", "pf", "pf.", "klavier"], isGrandStaff: true, midiProgram: 1 },
  { name: "Piano", abbreviation: "Pno.", canonicalGroup: "klavier", category: "Tasten", aliases: ["piano", "pno", "pno.", "pianoforte"], isGrandStaff: true, midiProgram: 1 },
  { name: "Fl\xFCgel", abbreviation: "Flg.", canonicalGroup: "klavier", category: "Tasten", aliases: ["fluegel", "grand piano"], isGrandStaff: true, midiProgram: 1 },
  { name: "Orgel", abbreviation: "Org.", category: "Tasten", aliases: ["org", "org.", "organ"], isGrandStaff: true, midiProgram: 20 },
  { name: "Cembalo", abbreviation: "Cemb.", category: "Tasten", aliases: ["cemb", "cemb.", "harpsichord", "klavecin"], isGrandStaff: true, midiProgram: 7 },
  { name: "E-Piano", abbreviation: "E-Pno.", category: "Tasten", aliases: ["electric piano", "epiano", "rhodes"], isGrandStaff: true, midiProgram: 5 },
  { name: "Akkordeon", abbreviation: "Akk.", category: "Tasten", aliases: ["akk", "akk.", "accordion"], isGrandStaff: true, midiProgram: 22 },
  { name: "Celesta", abbreviation: "Cel.", category: "Tasten", aliases: ["cel", "cel."], isGrandStaff: true, transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 9 },
  { name: "Harmonium", abbreviation: "Harm.", category: "Tasten", aliases: ["harm", "harm."], isGrandStaff: true, midiProgram: 21 },
  // Streicher
  { name: "Violine", abbreviation: "Vl.", category: "Streicher", aliases: ["vl", "vl.", "vln", "vln.", "violin", "geige"], defaultClef: "treble", midiProgram: 41 },
  { name: "Violine 1", abbreviation: "Vl. 1", category: "Streicher", aliases: ["vl 1", "vl. 1", "vl. i", "violine i", "violin 1", "violin i"], defaultClef: "treble", midiProgram: 41 },
  { name: "Violine 2", abbreviation: "Vl. 2", category: "Streicher", aliases: ["vl 2", "vl. 2", "vl. ii", "violine ii", "violin 2", "violin ii"], defaultClef: "treble", midiProgram: 41 },
  { name: "Bratsche", abbreviation: "Br.", canonicalGroup: "viola", category: "Streicher", aliases: ["br", "br.", "va", "va.", "viola"], defaultClef: "alto", midiProgram: 42 },
  { name: "Viola", abbreviation: "Vla.", canonicalGroup: "viola", category: "Streicher", aliases: ["vla", "vla.", "va", "va.", "bratsche"], defaultClef: "alto", midiProgram: 42 },
  { name: "Violoncello", abbreviation: "Vc.", canonicalGroup: "cello", category: "Streicher", aliases: ["vc", "vc.", "vlc", "vlc.", "cello"], defaultClef: "bass", midiProgram: 43 },
  { name: "Cello", abbreviation: "Vc.", canonicalGroup: "cello", category: "Streicher", aliases: ["vcl", "vc", "vc.", "violoncello"], defaultClef: "bass", midiProgram: 43 },
  { name: "Kontrabass", abbreviation: "Kb.", category: "Streicher", aliases: ["kb", "kb.", "cb", "cb.", "db", "double bass", "contrabass"], defaultClef: "bass", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 44 },
  { name: "Harfe", abbreviation: "Hf.", category: "Streicher", aliases: ["hf", "hf.", "hp", "hp.", "harp"], isGrandStaff: true, midiProgram: 47 },
  // Holzbläser
  { name: "Fl\xF6te", abbreviation: "Fl.", canonicalGroup: "floete", category: "Holzbl\xE4ser", aliases: ["fl", "fl.", "flote", "flute", "querfl\xF6te", "querflote"], defaultClef: "treble", midiProgram: 74 },
  { name: "Querfl\xF6te", abbreviation: "Qfl.", canonicalGroup: "floete", category: "Holzbl\xE4ser", aliases: ["qfl", "qfl.", "fl\xF6te", "flote"], defaultClef: "treble", midiProgram: 74 },
  { name: "Piccolo", abbreviation: "Picc.", category: "Holzbl\xE4ser", aliases: ["picc", "picc.", "piccolofl\xF6te"], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 73 },
  { name: "Altfl\xF6te", abbreviation: "Afl.", category: "Holzbl\xE4ser", aliases: ["afl", "afl.", "altflote", "alto flute"], defaultClef: "treble", transpose: { diatonic: -3, chromatic: -5 }, midiProgram: 74 },
  { name: "Oboe", abbreviation: "Ob.", category: "Holzbl\xE4ser", aliases: ["ob", "ob.", "oboe"], defaultClef: "treble", midiProgram: 69 },
  { name: "Oboe d\u2019amore", abbreviation: "Ob. d\u2019am.", category: "Holzbl\xE4ser", aliases: ["ob d amore", "ob d am", "oboe damore", "oboe d'amore", "oboe d amore", "liebesoboe"], defaultClef: "treble", transpose: { diatonic: -2, chromatic: -3 }, midiProgram: 69 },
  { name: "Englischhorn", abbreviation: "Eh.", category: "Holzbl\xE4ser", aliases: ["eh", "eh.", "engl. horn", "englisch horn", "cor anglais", "english horn"], defaultClef: "treble", transpose: { diatonic: -4, chromatic: -7 }, midiProgram: 70 },
  { name: "Klarinette", abbreviation: "Kl.", category: "Holzbl\xE4ser", aliases: ["kl", "kl.", "cl", "cl.", "klar", "klar.", "clarinet"], defaultClef: "treble", midiProgram: 72 },
  { name: "Klarinette in B", abbreviation: "Kl. (B)", category: "Holzbl\xE4ser", aliases: ["klar in b", "kl. in b", "cl. in bb", "bb clarinet", "b-klarinette"], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 72 },
  { name: "Klarinette in A", abbreviation: "Kl. (A)", category: "Holzbl\xE4ser", aliases: ["klar in a", "kl. in a", "cl. in a", "a-klarinette"], defaultClef: "treble", transpose: { diatonic: -2, chromatic: -3 }, midiProgram: 72 },
  { name: "Bassklarinette", abbreviation: "Bkl.", category: "Holzbl\xE4ser", aliases: ["bkl", "bkl.", "bcl", "bcl.", "bass clarinet"], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2, octaveChange: -1 }, midiProgram: 72 },
  { name: "Fagott", abbreviation: "Fg.", category: "Holzbl\xE4ser", aliases: ["fg", "fg.", "fag", "fag.", "bsn", "bsn.", "bassoon"], defaultClef: "bass", midiProgram: 71 },
  { name: "Kontrafagott", abbreviation: "Kfg.", category: "Holzbl\xE4ser", aliases: ["kfg", "kfg.", "cbsn", "contrabassoon"], defaultClef: "bass", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 71 },
  { name: "Blockfl\xF6te", abbreviation: "Blfl.", category: "Holzbl\xE4ser", aliases: ["blfl", "blfl.", "recorder"], defaultClef: "treble", midiProgram: 75 },
  { name: "Sopranblockfl\xF6te", abbreviation: "Sblfl.", category: "Holzbl\xE4ser", aliases: ["sblfl", "soprano recorder", "descant recorder"], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 75 },
  { name: "Altblockfl\xF6te", abbreviation: "Ablfl.", category: "Holzbl\xE4ser", aliases: ["ablfl", "alto recorder", "treble recorder"], defaultClef: "treble", midiProgram: 75 },
  { name: "Tenorblockfl\xF6te", abbreviation: "Tblfl.", category: "Holzbl\xE4ser", aliases: ["tblfl", "tenor recorder"], defaultClef: "treble", midiProgram: 75 },
  { name: "Bassblockfl\xF6te", abbreviation: "Bblfl.", category: "Holzbl\xE4ser", aliases: ["bblfl", "bass recorder"], defaultClef: "bass", midiProgram: 75 },
  { name: "Saxophon", abbreviation: "Sax.", category: "Holzbl\xE4ser", aliases: ["sax", "sax.", "saxophone"], defaultClef: "treble", midiProgram: 66 },
  { name: "Sopransaxophon", abbreviation: "S-Sax.", category: "Holzbl\xE4ser", aliases: ["s-sax", "ssax", "soprano sax"], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 65 },
  { name: "Altsaxophon", abbreviation: "A-Sax.", category: "Holzbl\xE4ser", aliases: ["a-sax", "asax", "alto sax"], defaultClef: "treble", transpose: { diatonic: -5, chromatic: -9 }, midiProgram: 66 },
  { name: "Tenorsaxophon", abbreviation: "T-Sax.", category: "Holzbl\xE4ser", aliases: ["t-sax", "tsax", "tenor sax"], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2, octaveChange: -1 }, midiProgram: 67 },
  { name: "Baritonsaxophon", abbreviation: "Bar-Sax.", category: "Holzbl\xE4ser", aliases: ["bar-sax", "bsax", "baritone sax"], defaultClef: "treble", transpose: { diatonic: -5, chromatic: -9, octaveChange: -1 }, midiProgram: 68 },
  // Blechbläser
  { name: "Horn", abbreviation: "Hn.", category: "Blechbl\xE4ser", aliases: ["hn", "hn.", "hr", "hr.", "waldhorn", "french horn"], defaultClef: "treble", transpose: { diatonic: -4, chromatic: -7 }, midiProgram: 61 },
  { name: "Horn in F", abbreviation: "Hn. (F)", category: "Blechbl\xE4ser", aliases: ["hn in f", "f-horn", "horn f"], defaultClef: "treble", transpose: { diatonic: -4, chromatic: -7 }, midiProgram: 61 },
  { name: "Trompete", abbreviation: "Trp.", category: "Blechbl\xE4ser", aliases: ["tr", "tr.", "trp", "trp.", "tpt", "tpt.", "trumpet"], defaultClef: "treble", midiProgram: 57 },
  { name: "Trompete in B", abbreviation: "Trp. (B)", category: "Blechbl\xE4ser", aliases: ["trp in b", "bb trumpet", "b-trompete"], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 57 },
  { name: "Fl\xFCgelhorn", abbreviation: "Flgh.", category: "Blechbl\xE4ser", aliases: ["flgh", "flgh.", "flugelhorn"], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2 }, midiProgram: 57 },
  { name: "Tenorhorn", abbreviation: "Th.", category: "Blechbl\xE4ser", aliases: ["th", "th.", "ten.h."], defaultClef: "treble", transpose: { diatonic: -1, chromatic: -2, octaveChange: -1 }, midiProgram: 58 },
  { name: "Bariton", abbreviation: "Bar.", category: "Blechbl\xE4ser", aliases: ["bar", "bar.", "baritone"], defaultClef: "bass", midiProgram: 58 },
  { name: "Euphonium", abbreviation: "Euph.", category: "Blechbl\xE4ser", aliases: ["euph", "euph."], defaultClef: "bass", midiProgram: 58 },
  { name: "Posaune", abbreviation: "Pos.", category: "Blechbl\xE4ser", aliases: ["pos", "pos.", "tbn", "tbn.", "trb", "trombone"], defaultClef: "bass", midiProgram: 58 },
  { name: "Bassposaune", abbreviation: "Bpos.", category: "Blechbl\xE4ser", aliases: ["bpos", "bpos.", "btbn", "bass trombone"], defaultClef: "bass", midiProgram: 58 },
  { name: "Tuba", abbreviation: "Tba.", category: "Blechbl\xE4ser", aliases: ["tb", "tb.", "tba", "tba."], defaultClef: "bass", midiProgram: 59 },
  // Gesang & Chor
  { name: "Gesang", abbreviation: "Ges.", category: "Gesang & Chor", aliases: ["voc", "voc.", "voice", "vocal", "melodie", "singstimme"], defaultClef: "treble", midiProgram: 53 },
  { name: "Stimme", abbreviation: "St.", category: "Gesang & Chor", aliases: ["st.", "singstimme", "voice"], defaultClef: "treble", midiProgram: 53 },
  { name: "Sopran", abbreviation: "S.", category: "Gesang & Chor", aliases: ["s", "s.", "sop", "sop.", "soprano"], defaultClef: "treble", midiProgram: 53 },
  { name: "Alt", abbreviation: "A.", category: "Gesang & Chor", aliases: ["a", "a.", "alto"], defaultClef: "treble", midiProgram: 53 },
  { name: "Tenor", abbreviation: "T.", category: "Gesang & Chor", aliases: ["t", "t.", "ten", "ten."], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 53 },
  { name: "Bass", abbreviation: "B.", category: "Gesang & Chor", aliases: ["b", "b.", "bs"], defaultClef: "bass", midiProgram: 53 },
  { name: "Chor", abbreviation: "Ch.", category: "Gesang & Chor", aliases: ["choir", "ch.", "satb"], defaultClef: "treble", midiProgram: 53 },
  { name: "Solo", abbreviation: "Solo", category: "Gesang & Chor", aliases: ["solist", "solostimme"], defaultClef: "treble", midiProgram: 53 },
  // Zupf & Schlagwerk
  { name: "Gitarre", abbreviation: "Git.", category: "Zupf & Schlagwerk", aliases: ["git", "git.", "gtr", "gtr.", "guitar"], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 25 },
  { name: "E-Gitarre", abbreviation: "E-Git.", category: "Zupf & Schlagwerk", aliases: ["egit", "electric guitar"], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 28 },
  { name: "E-Bass", abbreviation: "E-Bass", category: "Zupf & Schlagwerk", aliases: ["ebass", "bassgitarre", "electric bass"], defaultClef: "bass", transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 }, midiProgram: 34 },
  { name: "Mandoline", abbreviation: "Mand.", category: "Zupf & Schlagwerk", aliases: ["mand", "mand.", "mandolin"], defaultClef: "treble", midiProgram: 26 },
  { name: "Pauke", abbreviation: "Pk.", category: "Zupf & Schlagwerk", aliases: ["pk", "pk.", "pauken", "timp", "timp.", "timpani"], defaultClef: "bass", midiProgram: 48 },
  { name: "Schlagzeug", abbreviation: "Schlzg.", category: "Zupf & Schlagwerk", aliases: ["dr", "dr.", "drums", "drumset", "schlzg"], defaultClef: "bass", midiProgram: 1, isPercussion: true },
  { name: "Xylophon", abbreviation: "Xyl.", category: "Zupf & Schlagwerk", aliases: ["xyl", "xyl.", "xylophone"], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 }, midiProgram: 14 },
  { name: "Vibraphon", abbreviation: "Vib.", category: "Zupf & Schlagwerk", aliases: ["vib", "vib.", "vibraphone"], defaultClef: "treble", midiProgram: 12 },
  { name: "Marimba", abbreviation: "Mar.", category: "Zupf & Schlagwerk", aliases: ["mar", "mar.", "marimbaphon"], defaultClef: "treble", midiProgram: 13 },
  { name: "Glockenspiel", abbreviation: "Glsp.", category: "Zupf & Schlagwerk", aliases: ["glsp", "glsp.", "glock"], defaultClef: "treble", transpose: { diatonic: 0, chromatic: 0, octaveChange: 2 }, midiProgram: 10 },
  { name: "Triangel", abbreviation: "Trg.", category: "Zupf & Schlagwerk", aliases: ["trg", "trg.", "triangle"], midiProgram: 1, isPercussion: true },
  { name: "Becken", abbreviation: "Bck.", category: "Zupf & Schlagwerk", aliases: ["bck", "bck.", "cym", "cymbals"], midiProgram: 1, isPercussion: true }
];
function foldUmlauts(text) {
  return text.toLowerCase().replace(/[’‘`´]/g, "'").replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss").replace(/[.,;:!?()[\]{}]/g, " ").replace(/\s+/g, " ").trim();
}
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}
function findInstrumentOption(query) {
  if (!query) return void 0;
  const qFold = foldUmlauts(query);
  if (!qFold) return void 0;
  for (const opt of COMMON_INSTRUMENTS) {
    if (foldUmlauts(opt.name) === qFold) return opt;
  }
  for (const opt of COMMON_INSTRUMENTS) {
    if (opt.abbreviation && foldUmlauts(opt.abbreviation) === qFold) return opt;
  }
  for (const opt of COMMON_INSTRUMENTS) {
    if (opt.aliases?.some((al) => foldUmlauts(al) === qFold)) return opt;
  }
  return void 0;
}
function getInstrumentAbbreviation(name) {
  const opt = findInstrumentOption(name);
  return opt?.abbreviation;
}
function getInstrumentTranspose(name) {
  const opt = findInstrumentOption(name);
  return opt?.transpose ? { ...opt.transpose } : void 0;
}
function getInstrumentMidiProgram(name) {
  const opt = findInstrumentOption(name);
  return opt?.midiProgram;
}
function isInstrumentPercussion(name) {
  return Boolean(findInstrumentOption(name)?.isPercussion);
}
function isNonZeroTranspose(t) {
  if (!t) return false;
  return t.diatonic !== 0 || t.chromatic !== 0 || (t.octaveChange ?? 0) !== 0;
}
function getCanonicalInstrumentKey(name) {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  const opt = findInstrumentOption(trimmed);
  if (opt) {
    return foldUmlauts(opt.canonicalGroup ?? opt.name);
  }
  const folded = foldUmlauts(trimmed);
  return folded || null;
}
function doInstrumentNamesMatch(a, b) {
  const keyA = getCanonicalInstrumentKey(a);
  const keyB = getCanonicalInstrumentKey(b);
  if (!keyA || !keyB) return false;
  return keyA === keyB;
}
function matchOcrInstrumentNameDetails(rawText) {
  const cleaned = rawText.replace(/[\r\n\t]+/g, " ").replace(/[|¦_=~^<>\\/{}[\]]+/g, " ").replace(/[’‘`´]/g, "\u2019").replace(/^[^A-Za-zÄÖÜäöüß]+/, "").replace(/[^A-Za-zÄÖÜäöüß0-9.’'\- ]+$/, "").replace(/\s+/g, " ").trim();
  if (cleaned.length < 2) return null;
  const letterCount = (cleaned.match(/[A-Za-zÄÖÜäöüß]/g) ?? []).length;
  if (letterCount < 2 || letterCount / cleaned.length < 0.55) return null;
  const folded = foldUmlauts(cleaned);
  const deConfused = folded.replace(/0/g, "o").replace(/1/g, "l").replace(/rn/g, "m").replace(/vv/g, "w").replace(/cl/g, "d");
  for (const opt of COMMON_INSTRUMENTS) {
    const nFold = foldUmlauts(opt.name);
    if (folded === nFold || deConfused === nFold) {
      return {
        name: opt.name,
        abbreviation: opt.abbreviation,
        option: opt,
        matchedFromAlias: false
      };
    }
  }
  for (const opt of COMMON_INSTRUMENTS) {
    const extras = [
      ...opt.abbreviation ? [opt.abbreviation] : [],
      ...opt.aliases ?? []
    ];
    for (const cand of extras) {
      const cFold = foldUmlauts(cand);
      if (cFold.length < 2) continue;
      if (folded === cFold || deConfused === cFold) {
        return {
          name: opt.name,
          abbreviation: opt.abbreviation ?? cleaned,
          option: opt,
          matchedFromAlias: true
        };
      }
    }
  }
  let bestOption = null;
  let bestScore = 0;
  let bestIsAlias = false;
  for (const opt of COMMON_INSTRUMENTS) {
    const candidates = [
      { value: opt.name, isAlias: false },
      ...opt.abbreviation ? [{ value: opt.abbreviation, isAlias: true }] : [],
      ...(opt.aliases ?? []).map((value) => ({ value, isAlias: true }))
    ];
    for (const cand of candidates) {
      const cFold = foldUmlauts(cand.value);
      if (cFold.length < 2) continue;
      if (cFold.length < 4 && Math.abs(cFold.length - folded.length) > 0) continue;
      const distRaw = levenshtein(folded, cFold);
      const distFix = levenshtein(deConfused, cFold);
      const dist = Math.min(distRaw, distFix);
      const maxLen = Math.max(folded.length, cFold.length);
      const sim = 1 - dist / maxLen;
      if (sim > bestScore) {
        bestScore = sim;
        bestOption = opt;
        bestIsAlias = cand.isAlias;
      }
    }
  }
  if (bestOption && bestScore >= 0.68) {
    return {
      name: bestOption.name,
      abbreviation: bestOption.abbreviation,
      option: bestOption,
      matchedFromAlias: bestIsAlias
    };
  }
  if (/^[A-ZÄÖÜa-zäöüß][A-Za-zÄÖÜäöüß0-9.’'\- ]{2,32}$/.test(cleaned)) {
    const normalizedName = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    return {
      name: normalizedName,
      abbreviation: cleaned.endsWith(".") && cleaned.length <= 10 ? normalizedName : void 0,
      matchedFromAlias: false
    };
  }
  return null;
}

// src/utils/chordSymbolParser.ts
var VALID_STEPS = /* @__PURE__ */ new Set(["C", "D", "E", "F", "G", "A", "B"]);
var GERMAN_SYLLABLES = [
  { token: "cisis", step: "C", alter: 2 },
  { token: "disis", step: "D", alter: 2 },
  { token: "eisis", step: "E", alter: 2 },
  { token: "fisis", step: "F", alter: 2 },
  { token: "gisis", step: "G", alter: 2 },
  { token: "aisis", step: "A", alter: 2 },
  { token: "hisis", step: "B", alter: 2 },
  { token: "ceses", step: "C", alter: -2 },
  { token: "deses", step: "D", alter: -2 },
  { token: "eses", step: "E", alter: -2 },
  { token: "feses", step: "F", alter: -2 },
  { token: "geses", step: "G", alter: -2 },
  { token: "asas", step: "A", alter: -2 },
  { token: "heses", step: "B", alter: -2 },
  { token: "cis", step: "C", alter: 1 },
  { token: "dis", step: "D", alter: 1 },
  { token: "eis", step: "E", alter: 1 },
  { token: "fis", step: "F", alter: 1 },
  { token: "gis", step: "G", alter: 1 },
  { token: "ais", step: "A", alter: 1 },
  { token: "his", step: "B", alter: 1 },
  { token: "ces", step: "C", alter: -1 },
  { token: "des", step: "D", alter: -1 },
  { token: "ges", step: "G", alter: -1 },
  { token: "hes", step: "B", alter: -1 },
  { token: "es", step: "E", alter: -1 },
  { token: "as", step: "A", alter: -1 }
];
function normalizeChordOcrText(raw) {
  let s = raw.trim().replace(/\u266f/g, "#").replace(/\u266d/g, "b").replace(/\u266e/g, "").replace(/[º°]/g, "\xB0").replace(/[øØ]/g, "\xF8").replace(/[△Δ▲]/g, "\u0394").replace(/[−–—]/g, "-").replace(/\s+/g, "").replace(/^\|+|\|+$/g, "").replace(/^[.,;:!'"`]+|[.,;:!'"`]+$/g, "");
  let prev = "";
  while (s !== prev) {
    prev = s;
    if (s.startsWith("(") && s.endsWith(")") || s.startsWith("[") && s.endsWith("]") || s.startsWith("{") && s.endsWith("}")) {
      s = s.slice(1, -1);
    } else if (s.startsWith("(") && !s.includes(")")) {
      s = s.slice(1);
    } else if (s.endsWith(")") && !s.includes("(")) {
      s = s.slice(0, -1);
    } else if (s.startsWith("[") && !s.includes("]")) {
      s = s.slice(1);
    } else if (s.endsWith("]") && !s.includes("[")) {
      s = s.slice(0, -1);
    }
    s = s.replace(/^[.,;:!'"`]+|[.,;:!'"`]+$/g, "");
  }
  return s;
}
function detectOuterParentheses(raw) {
  const compact = raw.trim().replace(/\s+/g, "").replace(/^[.,;:!'"`|]+|[.,;:!'"`|]+$/g, "");
  if (compact.length < 3) return false;
  const pairs = [
    ["(", ")"],
    ["[", "]"],
    ["{", "}"]
  ];
  for (const [open, close] of pairs) {
    if (compact.startsWith(open) && compact.endsWith(close)) {
      let depth = 0;
      let wrapsAll = true;
      for (let i = 0; i < compact.length; i++) {
        if (compact[i] === open) depth++;
        else if (compact[i] === close) depth--;
        if (depth === 0 && i < compact.length - 1) {
          wrapsAll = false;
          break;
        }
      }
      if (wrapsAll && depth === 0) return true;
    }
  }
  return false;
}
function detectChordNotationMode(rawTexts) {
  let deScore = 0;
  let enScore = 0;
  for (const raw of rawTexts) {
    const cleaned = normalizeChordOcrText(raw);
    if (!cleaned) continue;
    const [head, bass] = cleaned.split("/");
    for (const part of [head, bass].filter(Boolean)) {
      if (/^[Hh](?![a-zA-Z]|$)/.test(part) || /^[Hh](?:m|maj|min|dim|aug|sus|add|7|6|5|9|°|ø|Δ|-)/.test(part)) {
        deScore += 4;
      }
      if (/^(?:Fis|Cis|Gis|Dis|Ais|His|Es|As|Des|Ges|Ces)(?:[^a-z]|$)/i.test(part)) {
        deScore += 3;
      }
      if (/^Bb(?:[^a-z]|$)/.test(part)) {
        enScore += 4;
      }
      if (/^[A-G]b(?:[^a-z]|$)/.test(part) && !/^Ab/.test(part)) {
        enScore += 1;
      }
      if (/^[A-G]#(?:[^a-z]|$)/.test(part)) {
        enScore += 1;
      }
      if (/^[A-G]maj7?/.test(part) || /^[A-G]min7?/.test(part)) {
        enScore += 0.5;
      }
      if (/^(?:a|c|d|e|f|g|h)(?:m|7|6|9|°|ø)?$/.test(part)) {
        deScore += 1.5;
      }
    }
  }
  return deScore > enScore ? "de" : "en";
}
function resolveEffectiveChordNotation(mode, harmonies) {
  if (mode === "de" || mode === "en") return mode;
  return detectChordNotationMode((harmonies ?? []).map((h) => h.rawText));
}
function parsePitchToken(token, mode, allowLowercaseMinor) {
  if (!token) return null;
  const lower = token.toLowerCase();
  for (const entry of GERMAN_SYLLABLES) {
    if (lower.startsWith(entry.token)) {
      const firstChar = token[0];
      const rest2 = token.slice(entry.token.length);
      if (entry.token === "as" && /^[a-z]{2,}/i.test(rest2)) continue;
      if (entry.token === "es" && /^[a-z]{2,}/i.test(rest2)) continue;
      if (entry.token === "as" && rest2.startsWith("u")) continue;
      if (rest2 && !/^(?:m|M|min|maj|dim|aug|sus|add|dur|moll|[0-9#b°øΔ+\-()\/]|$)/i.test(rest2)) {
        continue;
      }
      const isLower2 = firstChar === firstChar.toLowerCase() && firstChar !== firstChar.toUpperCase();
      return {
        step: entry.step,
        alter: entry.alter,
        rest: rest2,
        impliedMinor: allowLowercaseMinor && isLower2,
        notationHint: "de"
      };
    }
  }
  const first = token[0];
  const upper = first.toUpperCase();
  const isLower = first >= "a" && first <= "z";
  let step = null;
  let alter = 0;
  let notationHint;
  if (upper === "H") {
    step = "B";
    alter = 0;
    notationHint = "de";
  } else if (VALID_STEPS.has(upper)) {
    step = upper;
  } else {
    return null;
  }
  let cursor = 1;
  if (token.startsWith("##", cursor) || token[cursor] === "x") {
    alter = 2;
    cursor += token[cursor] === "x" ? 1 : 2;
  } else if (token.startsWith("bb", cursor)) {
    alter = -2;
    cursor += 2;
    if (step === "B") notationHint = "en";
  } else if (token[cursor] === "#") {
    alter = 1;
    cursor += 1;
  } else if (token[cursor] === "b") {
    alter = -1;
    cursor += 1;
    if (step === "B") notationHint = "en";
  } else if (step === "B" && upper === "B") {
    if (mode === "de") {
      alter = -1;
      notationHint = "de";
    } else {
      alter = 0;
      notationHint = "en";
    }
  }
  const rest = token.slice(cursor);
  return {
    step,
    alter,
    rest,
    impliedMinor: allowLowercaseMinor && isLower,
    notationHint
  };
}
function parseKindSuffix(rawSuffix, impliedMinor) {
  const s = rawSuffix.trim();
  if (!s) {
    return impliedMinor ? { kind: "minor", kindText: "m" } : { kind: "major", kindText: "" };
  }
  const suffixParenMatch = s.match(/^\(([^()]+)\)$/);
  if (suffixParenMatch) {
    const inner = parseKindSuffix(suffixParenMatch[1], impliedMinor);
    if (inner) {
      return {
        kind: inner.kind,
        kindText: `(${inner.kindText || suffixParenMatch[1]})`
      };
    }
  }
  const minorParenMatch = s.match(/^(?:m|min|-|moll)\(([^()]+)\)$/i);
  if (minorParenMatch && parseKindSuffix(minorParenMatch[1], false)) {
    return {
      kind: "minor",
      kindText: `m(${minorParenMatch[1]})`
    };
  }
  if (/^(?:dur|maj)$/i.test(s) && s.length === 3) {
    return { kind: "major", kindText: "" };
  }
  if (/^moll$/i.test(s)) {
    return { kind: "minor", kindText: "m" };
  }
  if (/^(?:ø7?|m7b5|min7b5|-7b5|m7\(b5\)|dim7b5)$/i.test(s)) {
    return { kind: "half-diminished", kindText: "\xF87" };
  }
  if (/^(?:dim7|°7|o7)$/i.test(s)) {
    return { kind: "diminished-seventh", kindText: "\xB07" };
  }
  if (/^(?:dim|°|o)$/i.test(s)) {
    return { kind: "diminished", kindText: "\xB0" };
  }
  if (/^(?:aug7|\+7|7#5|7\+)$/i.test(s)) {
    return { kind: "augmented-seventh", kindText: "+7" };
  }
  if (/^(?:aug|\+)$/i.test(s)) {
    return { kind: "augmented", kindText: "+" };
  }
  if (s === "5") {
    return { kind: "power", kindText: "5" };
  }
  if (/^sus2$/i.test(s)) {
    return { kind: "suspended-second", kindText: "sus2" };
  }
  if (/^sus4?$/i.test(s)) {
    return { kind: "suspended-fourth", kindText: "sus4" };
  }
  if (/^7sus4?$/i.test(s)) {
    return { kind: "suspended-fourth", kindText: "7sus4" };
  }
  if (/^(?:maj9|M9|Δ9|j9)$/.test(s) || /^maj9$/i.test(s)) {
    return { kind: "major-ninth", kindText: "maj9" };
  }
  if (/^(?:maj7|M7|Δ7|Δ|j7)$/.test(s) || /^maj7$/i.test(s)) {
    return { kind: "major-seventh", kindText: "maj7" };
  }
  if (/^(?:m9|min9|-9)$/i.test(s) || impliedMinor && s === "9") {
    return { kind: "minor-ninth", kindText: "m9" };
  }
  if (/^(?:m7|min7|-7|moll7)$/i.test(s) || impliedMinor && s === "7") {
    return { kind: "minor-seventh", kindText: "m7" };
  }
  if (/^(?:m6|min6|-6)$/i.test(s) || impliedMinor && s === "6") {
    return { kind: "minor-sixth", kindText: "m6" };
  }
  if (/^(?:m|min|-|moll)$/.test(s) || /^min$/i.test(s)) {
    return { kind: "minor", kindText: "m" };
  }
  if (s === "6") {
    return { kind: "major-sixth", kindText: "6" };
  }
  if (s === "9") {
    return { kind: "dominant-ninth", kindText: "9" };
  }
  if (s === "7") {
    return { kind: "dominant", kindText: "7" };
  }
  if (/^(?:add9|\(add9\))$/i.test(s)) {
    return { kind: impliedMinor ? "minor" : "major", kindText: impliedMinor ? "madd9" : "add9" };
  }
  if (/^(?:madd9|m\(add9\))$/i.test(s)) {
    return { kind: "minor", kindText: "madd9" };
  }
  if (/^(?:m|min|maj|dim|aug|sus|add|Δ|°|ø|\+|-)?[0-9#b()+,]+$/i.test(s) && s.length <= 10) {
    return {
      kind: impliedMinor || /^m/i.test(s) ? "minor" : "other",
      kindText: impliedMinor && !/^m/i.test(s) ? `m${s}` : s
    };
  }
  return null;
}
function parseChordSymbol(raw, mode = "auto") {
  const parenthesized = detectOuterParentheses(raw);
  const cleaned = normalizeChordOcrText(raw);
  if (!cleaned || cleaned.length > 18) return null;
  const effectiveMode = mode === "auto" ? detectChordNotationMode([cleaned]) : mode;
  const slashParts = cleaned.split("/");
  if (slashParts.length > 2) return null;
  const [headToken, bassToken] = slashParts;
  const parsedHead = parsePitchToken(headToken, effectiveMode, true);
  if (!parsedHead) return null;
  const parsedKind = parseKindSuffix(parsedHead.rest, parsedHead.impliedMinor);
  if (!parsedKind) return null;
  let bassStep;
  let bassAlter;
  if (bassToken) {
    const parsedBass = parsePitchToken(bassToken, effectiveMode, false);
    if (!parsedBass || parsedBass.rest.length > 0) return null;
    bassStep = parsedBass.step;
    bassAlter = parsedBass.alter;
  }
  return {
    rootStep: parsedHead.step,
    rootAlter: parsedHead.alter,
    kind: parsedKind.kind,
    kindText: parsedKind.kindText,
    bassStep,
    bassAlter,
    rawText: parenthesized ? `(${cleaned})` : cleaned,
    parenthesized: parenthesized || void 0,
    notationHint: parsedHead.notationHint
  };
}
function formatPitchName(step, alter, mode, accidentalStyle) {
  const sharp = accidentalStyle === "unicode" ? "\u266F" : "#";
  const flat = accidentalStyle === "unicode" ? "\u266D" : "b";
  if (mode === "de") {
    if (step === "B") {
      if (alter === 0) return "H";
      if (alter === -1) return "B";
      if (alter === 1) return `H${sharp}`;
      if (alter === -2) return `B${flat}`;
      if (alter === 2) return `H${sharp}${sharp}`;
    }
  }
  if (alter === 1) return `${step}${sharp}`;
  if (alter === 2) return `${step}${sharp}${sharp}`;
  if (alter === -1) return `${step}${flat}`;
  if (alter === -2) return `${step}${flat}${flat}`;
  return step;
}
function formatChordSymbol(chord, mode, accidentalStyle = "unicode") {
  const root = formatPitchName(chord.rootStep, chord.rootAlter, mode, accidentalStyle);
  const suffix = chord.kindText ?? "";
  const bass = chord.bassStep ? `/${formatPitchName(chord.bassStep, chord.bassAlter ?? 0, mode, accidentalStyle)}` : "";
  const core = `${root}${suffix}${bass}`;
  return chord.parenthesized ? `(${core})` : core;
}
function chordKindToMusicXml(kind, kindText) {
  const map = {
    major: { value: "major", defaultText: "" },
    minor: { value: "minor", defaultText: "m" },
    dominant: { value: "dominant", defaultText: "7" },
    "major-seventh": { value: "major-seventh", defaultText: "maj7" },
    "minor-seventh": { value: "minor-seventh", defaultText: "m7" },
    diminished: { value: "diminished", defaultText: "\xB0" },
    "diminished-seventh": { value: "diminished-seventh", defaultText: "\xB07" },
    "half-diminished": { value: "half-diminished", defaultText: "\xF87" },
    augmented: { value: "augmented", defaultText: "+" },
    "augmented-seventh": { value: "augmented-seventh", defaultText: "+7" },
    "suspended-second": { value: "suspended-second", defaultText: "sus2" },
    "suspended-fourth": { value: "suspended-fourth", defaultText: "sus4" },
    "major-sixth": { value: "major-sixth", defaultText: "6" },
    "minor-sixth": { value: "minor-sixth", defaultText: "m6" },
    "dominant-ninth": { value: "dominant-ninth", defaultText: "9" },
    "major-ninth": { value: "major-ninth", defaultText: "maj9" },
    "minor-ninth": { value: "minor-ninth", defaultText: "m9" },
    power: { value: "power", defaultText: "5" },
    other: { value: "other", defaultText: "" }
  };
  const entry = map[kind] ?? map.major;
  const effectiveText = kindText !== void 0 ? kindText : entry.defaultText;
  return effectiveText ? { value: entry.value, text: effectiveText } : { value: entry.value };
}

// src/utils/musicXmlBuilder.ts
var DIVISIONS = 64;
var TYPE_TO_DIVISIONS = {
  whole: 256,
  half: 128,
  quarter: 64,
  eighth: 32,
  "16th": 16,
  "32nd": 8,
  "64th": 4
};
var ALLOWED_DYNAMICS = /* @__PURE__ */ new Set([
  "p",
  "pp",
  "ppp",
  "pppp",
  "ppppp",
  "pppppp",
  "f",
  "ff",
  "fff",
  "ffff",
  "fffff",
  "ffffff",
  "mp",
  "mf",
  "sf",
  "sfp",
  "sfpp",
  "fp",
  "rf",
  "rfz",
  "sfz",
  "sffz",
  "fz",
  "n",
  "pf",
  "sfzp"
]);
var ALLOWED_NOTE_TYPES = /* @__PURE__ */ new Set(["whole", "half", "quarter", "eighth", "16th", "32nd", "64th"]);
var ALLOWED_SYLLABICS = /* @__PURE__ */ new Set(["single", "begin", "middle", "end"]);
var ALLOWED_STEPS = /* @__PURE__ */ new Set(["A", "B", "C", "D", "E", "F", "G"]);
var ALLOWED_STEMS = /* @__PURE__ */ new Set(["up", "down", "double"]);
function escapeXml(value) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function safeStep(step) {
  const upper = String(step || "C").toUpperCase();
  return ALLOWED_STEPS.has(upper) ? upper : "C";
}
function safeNoteType(type) {
  return ALLOWED_NOTE_TYPES.has(type) ? type : "quarter";
}
function noteTypeToBeats(type, dots = 0) {
  const base = {
    whole: 4,
    half: 2,
    quarter: 1,
    eighth: 0.5,
    "16th": 0.25,
    "32nd": 0.125,
    "64th": 0.0625
  };
  let b = base[type] ?? 1;
  if (dots === 1) b *= 1.5;
  if (dots === 2) b *= 1.75;
  return b;
}
function noteDurationDivisions(note) {
  const baseDiv = TYPE_TO_DIVISIONS[note.type] ?? 64;
  if (note.dots === 1) return Math.round(baseDiv * 1.5);
  if (note.dots === 2) return Math.round(baseDiv * 1.75);
  return baseDiv;
}
function renderPitchXml(pitch) {
  const safeAlter = Number.isFinite(pitch.alter) ? Math.max(-2, Math.min(2, Math.round(pitch.alter ?? 0))) : 0;
  const safeOctave = Number.isFinite(pitch.octave) ? Math.max(0, Math.min(9, Math.round(pitch.octave))) : 4;
  const alterLine = safeAlter !== 0 ? `
          <alter>${safeAlter}</alter>` : "";
  return `        <pitch>
          <step>${safeStep(pitch.step)}</step>${alterLine}
          <octave>${safeOctave}</octave>
        </pitch>`;
}
function renderSingleNoteXml(note, pitchOverride, isChord = false, multiStaffPart = false) {
  const dur = noteDurationDivisions(note);
  const staffNum = note.staff ?? 1;
  const rawVoice = note.voice ?? 1;
  const voiceNum = multiStaffPart ? rawVoice + (staffNum - 1) * 4 : rawVoice;
  const safeType = safeNoteType(note.type);
  const dotCount = Math.max(0, Math.min(2, Math.round(note.dots ?? 0)));
  const dotTags = Array.from({ length: dotCount }, () => "        <dot/>").join("\n");
  const staffTag = multiStaffPart ? `
        <staff>${staffNum}</staff>` : "";
  if (note.isRest) {
    return `      <note>
        <rest/>
        <duration>${dur}</duration>
        <voice>${voiceNum}</voice>
        <type>${safeType}</type>${dotTags ? `
${dotTags}` : ""}${staffTag}
      </note>`;
  }
  const p = pitchOverride ?? note.pitch ?? { step: "C", octave: 4 };
  const chordTag = isChord ? "\n        <chord/>" : "";
  const tieTag = note.tie === "start" || note.tie === "stop" ? `
        <tie type="${note.tie}"/>` : note.tie === "continue" ? `
        <tie type="stop"/>
        <tie type="start"/>` : "";
  const stemTag = !isChord && note.stemDirection && ALLOWED_STEMS.has(note.stemDirection) ? `
        <stem>${note.stemDirection}</stem>` : "";
  const notationLines = [];
  if (note.tie === "continue") {
    notationLines.push('          <tied type="stop"/>');
    notationLines.push('          <tied type="start"/>');
  } else if (note.tie === "start" || note.tie === "stop") {
    notationLines.push(`          <tied type="${note.tie}"/>`);
  }
  if (!isChord) {
    if (note.slur === "continue") {
      notationLines.push('          <slur type="stop" number="1"/>');
      notationLines.push('          <slur type="start" number="1"/>');
    } else if (note.slur === "start" || note.slur === "stop") {
      notationLines.push(`          <slur type="${note.slur}" number="1"/>`);
    }
  }
  const notationsTag = notationLines.length > 0 ? `
        <notations>
${notationLines.join("\n")}
        </notations>` : "";
  const lyricTags = !isChord && note.lyrics && note.lyrics.length > 0 ? [...note.lyrics].sort((a, b) => a.verse - b.verse).map((ly) => {
    const safeVerse = Math.max(1, Math.min(20, Math.round(Number(ly.verse) || 1)));
    const safeSyllabic = ALLOWED_SYLLABICS.has(ly.syllabic) ? ly.syllabic : "single";
    return `
        <lyric number="${safeVerse}">
          <syllabic>${safeSyllabic}</syllabic>
          <text>${escapeXml(ly.text)}</text>${ly.extend ? "\n          <extend/>" : ""}
        </lyric>`;
  }).join("") : "";
  const normalizedDynamic = note.dynamic ? note.dynamic.trim().toLowerCase() : "";
  const dynamicBlock = !isChord && ALLOWED_DYNAMICS.has(normalizedDynamic) ? `      <direction placement="below">
        <direction-type>
          <dynamics><${normalizedDynamic}/></dynamics>
        </direction-type>
      </direction>
` : "";
  return `${dynamicBlock}      <note>${chordTag}
${renderPitchXml(p)}
        <duration>${dur}</duration>${tieTag}
        <voice>${voiceNum}</voice>
        <type>${safeType}</type>${dotTags ? `
${dotTags}` : ""}${stemTag}${staffTag}${notationsTag}${lyricTags}
      </note>`;
}
function clefToSignAndLine(clef) {
  return {
    sign: clef === "bass" ? "F" : clef === "alto" ? "C" : "G",
    line: clef === "bass" ? 4 : clef === "alto" ? 3 : 2
  };
}
function buildPartMeasuresXml(params) {
  const { part, tempoBpm, timeBeats, timeBeatType, emitMetronome } = params;
  const staffCount = Math.max(1, part.staffCount || 1);
  const multiStaffPart = staffCount > 1;
  const tempo = Math.max(30, Math.min(240, Math.round(tempoBpm || 100)));
  let activeBeats = timeBeats;
  let activeBeatType = timeBeatType;
  return part.measures.map((measure, idx) => {
    let attributesBlock = "";
    if (idx === 0) {
      activeBeats = measure.timeBeats ?? timeBeats;
      activeBeatType = measure.timeBeatType ?? timeBeatType;
      const keyList = part.staveKeyFifths && part.staveKeyFifths.length === staffCount ? part.staveKeyFifths : Array.from({ length: staffCount }, () => part.keyFifths);
      const allSameKey = keyList.every((k) => k === keyList[0]);
      const keyXml = !multiStaffPart || allSameKey ? `        <key>
          <fifths>${keyList[0]}</fifths>
        </key>` : keyList.map(
        (fifths, sIdx) => `        <key number="${sIdx + 1}">
          <fifths>${fifths}</fifths>
        </key>`
      ).join("\n");
      const clefList = part.staveClefs && part.staveClefs.length === staffCount ? part.staveClefs : Array.from({ length: staffCount }, () => part.clef);
      const stavesXml = multiStaffPart ? `
        <staves>${staffCount}</staves>` : "";
      const clefXml = multiStaffPart ? clefList.map((cl, sIdx) => {
        const { sign, line } = clefToSignAndLine(cl);
        return `        <clef number="${sIdx + 1}">
          <sign>${sign}</sign>
          <line>${line}</line>
        </clef>`;
      }).join("\n") : (() => {
        const { sign, line } = clefToSignAndLine(clefList[0] ?? "treble");
        return `        <clef>
          <sign>${sign}</sign>
          <line>${line}</line>
        </clef>`;
      })();
      const transpose = part.transpose ?? getInstrumentTranspose(part.name);
      const transposeXml = isNonZeroTranspose(transpose) ? `
        <transpose>
          <diatonic>${transpose.diatonic}</diatonic>
          <chromatic>${transpose.chromatic}</chromatic>${transpose.octaveChange ? `
          <octave-change>${transpose.octaveChange}</octave-change>` : ""}
        </transpose>` : "";
      const metronomeXml = emitMetronome ? `      <direction placement="above">
        <direction-type>
          <metronome>
            <beat-unit>quarter</beat-unit>
            <per-minute>${tempo}</per-minute>
          </metronome>
        </direction-type>
        <sound tempo="${tempo}"/>
      </direction>
` : "";
      attributesBlock = `      <attributes>
        <divisions>${DIVISIONS}</divisions>
${keyXml}
        <time>
          <beats>${activeBeats}</beats>
          <beat-type>${activeBeatType}</beat-type>
        </time>${stavesXml}
${clefXml}${transposeXml}
      </attributes>
${metronomeXml}`;
    } else if (measure.timeBeats && measure.timeBeats !== activeBeats || measure.timeBeatType && measure.timeBeatType !== activeBeatType) {
      activeBeats = measure.timeBeats ?? activeBeats;
      activeBeatType = measure.timeBeatType ?? activeBeatType;
      attributesBlock = `      <attributes>
        <time>
          <beats>${activeBeats}</beats>
          <beat-type>${activeBeatType}</beat-type>
        </time>
      </attributes>
`;
    }
    const startBarlineXml = measure.startBarline === "repeat-start" ? `      <barline location="left">
        <bar-style>heavy-light</bar-style>
        <repeat direction="forward"/>
      </barline>
` : "";
    const renderHarmonyXml = (h) => {
      const xmlKind = chordKindToMusicXml(h.kind, h.kindText);
      const kindAttr = xmlKind.text ? ` text="${escapeXml(xmlKind.text)}"` : "";
      const rootAlter = Number.isFinite(h.rootAlter) ? Math.max(-2, Math.min(2, Math.round(h.rootAlter))) : 0;
      const rootAlterXml = rootAlter !== 0 ? `
          <root-alter>${rootAlter}</root-alter>` : "";
      const bassAlter = Number.isFinite(h.bassAlter) ? Math.max(-2, Math.min(2, Math.round(h.bassAlter ?? 0))) : 0;
      const bassXml = h.bassStep ? `
        <bass>
          <bass-step>${safeStep(h.bassStep)}</bass-step>${bassAlter !== 0 ? `
          <bass-alter>${bassAlter}</bass-alter>` : ""}
        </bass>` : "";
      const levelXml = h.parenthesized ? `
        <level parentheses="yes"/>` : "";
      return `      <harmony print-frame="no">
        <root>
          <root-step>${safeStep(h.rootStep)}</root-step>${rootAlterXml}
        </root>
        <kind${kindAttr}>${escapeXml(xmlKind.value)}</kind>${bassXml}${levelXml}
      </harmony>`;
    };
    const renderNoteList = (list, harmoniesForLane) => {
      if (!harmoniesForLane || harmoniesForLane.length === 0) {
        return list.map((n) => {
          const primary = renderSingleNoteXml(n, void 0, false, multiStaffPart);
          if (!n.isRest && n.chordPitches && n.chordPitches.length > 0) {
            const extras = n.chordPitches.map((cp) => renderSingleNoteXml(n, cp, true, multiStaffPart)).join("\n");
            return `${primary}
${extras}`;
          }
          return primary;
        }).join("\n");
      }
      const pending = [...harmoniesForLane].sort((a, b) => a.beatOffset - b.beatOffset);
      let beatCursor = 0;
      let pIdx = 0;
      const outParts = [];
      for (const n of list) {
        while (pIdx < pending.length && pending[pIdx].beatOffset <= beatCursor + 0.05) {
          outParts.push(renderHarmonyXml(pending[pIdx]));
          pIdx++;
        }
        const primary = renderSingleNoteXml(n, void 0, false, multiStaffPart);
        if (!n.isRest && n.chordPitches && n.chordPitches.length > 0) {
          const extras = n.chordPitches.map((cp) => renderSingleNoteXml(n, cp, true, multiStaffPart)).join("\n");
          outParts.push(`${primary}
${extras}`);
        } else {
          outParts.push(primary);
        }
        beatCursor += n.durationBeats;
      }
      while (pIdx < pending.length) {
        outParts.push(renderHarmonyXml(pending[pIdx]));
        pIdx++;
      }
      return outParts.join("\n");
    };
    const lanes = [];
    for (let staffNum = 1; staffNum <= staffCount; staffNum++) {
      for (const vNum of [1, 2, 3, 4]) {
        const laneNotes = measure.notes.filter(
          (n) => (n.staff ?? 1) === staffNum && (n.voice ?? 1) === vNum
        );
        if (laneNotes.length > 0) {
          lanes.push({ staffNum, voiceNum: vNum, notes: laneNotes });
        }
      }
    }
    const notesBlock = lanes.map((lane, lIdx) => {
      const block = renderNoteList(lane.notes, lIdx === 0 ? measure.harmonies : void 0);
      if (lIdx === 0) return block;
      const prevDivs = lanes[lIdx - 1].notes.reduce(
        (sum, n) => sum + noteDurationDivisions(n),
        0
      );
      return `      <backup>
        <duration>${Math.max(1, prevDivs)}</duration>
      </backup>
${block}`;
    }).join("\n");
    let barlineEnd = "";
    if (measure.endBarline === "repeat-end") {
      barlineEnd = `
      <barline location="right">
        <bar-style>light-heavy</bar-style>
        <repeat direction="backward"/>
      </barline>`;
    } else if (measure.endBarline === "double") {
      barlineEnd = `
      <barline location="right">
        <bar-style>light-light</bar-style>
      </barline>`;
    } else if (measure.endBarline === "final" || idx === part.measures.length - 1) {
      barlineEnd = `
      <barline location="right">
        <bar-style>light-heavy</bar-style>
      </barline>`;
    }
    const implicitAttr = measure.isPickup || measure.implicit ? ' implicit="yes"' : "";
    const safeMeasureNum = Math.max(0, Math.min(99999, Math.round(Number(measure.number) || 0)));
    return `    <measure number="${safeMeasureNum}"${implicitAttr}>
${attributesBlock}${startBarlineXml}${notesBlock}${barlineEnd}
    </measure>`;
  }).join("\n");
}
function buildMusicXml(score) {
  const parts = score.parts && score.parts.length > 0 ? score.parts : [
    {
      id: "P1",
      name: "Partitur (OMR)",
      staffCount: 1,
      staffGroupType: "single",
      clef: score.clef,
      keyFifths: score.keyFifths,
      measures: score.measures
    }
  ];
  const partListLines = [];
  let bracketGroupOpen = false;
  let groupNumberSeq = 1;
  let activeGroupNumber = 1;
  let pitchedChannelCursor = 1;
  const nextPitchedChannel = () => {
    const ch = pitchedChannelCursor;
    pitchedChannelCursor++;
    if (pitchedChannelCursor === 10) pitchedChannelCursor = 11;
    if (pitchedChannelCursor > 16) pitchedChannelCursor = 1;
    return ch;
  };
  parts.forEach((p, idx) => {
    const prevIsBracket = idx > 0 && parts[idx - 1].staffGroupType === "bracket";
    const nextIsBracket = idx < parts.length - 1 && parts[idx + 1].staffGroupType === "bracket";
    const isInBracket = p.staffGroupType === "bracket" && (prevIsBracket || nextIsBracket);
    if (isInBracket && !bracketGroupOpen) {
      activeGroupNumber = groupNumberSeq++;
      bracketGroupOpen = true;
      partListLines.push(
        `    <part-group type="start" number="${activeGroupNumber}">
      <group-symbol>bracket</group-symbol>
      <group-barline>yes</group-barline>
    </part-group>`
      );
    } else if (!isInBracket && bracketGroupOpen) {
      partListLines.push(`    <part-group type="stop" number="${activeGroupNumber}"/>`);
      bracketGroupOpen = false;
    }
    const partName = escapeXml(p.name || `Instrument ${idx + 1}`);
    const partAbbr = p.abbreviation?.trim();
    const abbrLine = partAbbr ? `
      <part-abbreviation>${escapeXml(partAbbr)}</part-abbreviation>` : "";
    const isPerc = isInstrumentPercussion(p.name);
    const midiProgram = Math.max(
      1,
      Math.min(128, Math.round(p.midiProgram ?? getInstrumentMidiProgram(p.name) ?? 1))
    );
    const instId = `${escapeXml(p.id)}-I1`;
    const midiChannel = isPerc ? 10 : nextPitchedChannel();
    const instrumentXml = p.midiProgram !== void 0 || getInstrumentMidiProgram(p.name) !== void 0 || isPerc ? `
      <score-instrument id="${instId}">
        <instrument-name>${partName}</instrument-name>
      </score-instrument>
      <midi-instrument id="${instId}">
        <midi-channel>${midiChannel}</midi-channel>
        <midi-program>${midiProgram}</midi-program>
      </midi-instrument>` : "";
    partListLines.push(
      `    <score-part id="${escapeXml(p.id)}">
      <part-name>${partName}</part-name>${abbrLine}${instrumentXml}
    </score-part>`
    );
    if (bracketGroupOpen && idx === parts.length - 1) {
      partListLines.push(`    <part-group type="stop" number="${activeGroupNumber}"/>`);
      bracketGroupOpen = false;
    }
  });
  const partsXml = parts.map((part, pIdx) => {
    const measuresXml = buildPartMeasuresXml({
      part,
      tempoBpm: score.tempoBpm,
      timeBeats: score.timeBeats,
      timeBeatType: score.timeBeatType,
      emitMetronome: pIdx === 0
    });
    return `  <part id="${escapeXml(part.id)}">
${measuresXml}
  </part>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
  <work>
    <work-title>${escapeXml(score.title || "Erkannte Partitur")}</work-title>
  </work>
  <identification>
    <creator type="composer">${escapeXml(score.composer || "Unbekannt")}</creator>
    <encoding>
      <software>ScoreBridge OMR Plugin for MuseScore</software>
      <encoding-date>${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}</encoding-date>
    </encoding>
  </identification>
  <part-list>
${partListLines.join("\n")}
  </part-list>
${partsXml}
</score-partwise>
`;
}

// src/omr/classicalOmr.ts
var STEPS = ["C", "D", "E", "F", "G", "A", "B"];
var SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
var FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];
function staffPosToPitch(pos, clef, keyFifths, explicitAlter) {
  const baseDiatonic = clef === "bass" ? 18 : 30;
  const diatonic = baseDiatonic + pos;
  const octave = Math.floor(diatonic / 7);
  const stepIdx = (diatonic % 7 + 7) % 7;
  const step = STEPS[stepIdx];
  let alter = 0;
  if (explicitAlter !== void 0) {
    alter = explicitAlter;
  } else if (keyFifths > 0 && SHARP_ORDER.slice(0, keyFifths).includes(step)) {
    alter = 1;
  } else if (keyFifths < 0 && FLAT_ORDER.slice(0, Math.abs(keyFifths)).includes(step)) {
    alter = -1;
  }
  return { step, alter, octave };
}
var MAX_IMAGE_BUFFER_BYTES = 25 * 1024 * 1024;
var MAX_IMAGE_DIMENSION = 12e3;
var MAX_IMAGE_PIXELS = 4e7;
function assertSafePngDimensions(buffer) {
  if (buffer.length < 24 || buffer.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("Ung\xFCltige PNG-Datei (IHDR-Header fehlt).");
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width === 0 || height === 0 || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION || width * height > MAX_IMAGE_PIXELS) {
    throw new Error("PNG-Bildaufl\xF6sung \xFCberschreitet das Sicherheitslimit (max. 40 MP / 12000 px).");
  }
}
function decodeImageBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_IMAGE_BUFFER_BYTES) {
    throw new Error("Bilddatei ist leer oder \xFCberschreitet das Limit von 25 MB.");
  }
  const isPng = mimeType === "image/png" || buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71;
  if (isPng) {
    assertSafePngDimensions(buffer);
    const decoded = import_pngjs.PNG.sync.read(buffer);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: new Uint8Array(decoded.data)
    };
  }
  const isJpeg = mimeType === "image/jpeg" || mimeType === "image/jpg" || buffer[0] === 255 && buffer[1] === 216;
  if (isJpeg) {
    const jpegOpts = {
      useTArray: true,
      formatAsRGBA: true,
      maxResolutionInMP: 40,
      maxMemoryUsageInMB: 256
    };
    const decoded = import_jpeg_js.default.decode(buffer, jpegOpts);
    if (decoded.width <= 0 || decoded.height <= 0 || decoded.width > MAX_IMAGE_DIMENSION || decoded.height > MAX_IMAGE_DIMENSION || decoded.width * decoded.height > MAX_IMAGE_PIXELS) {
      throw new Error("JPEG-Bildaufl\xF6sung \xFCberschreitet das Sicherheitslimit (max. 40 MP / 12000 px).");
    }
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: decoded.data
    };
  }
  throw new Error(
    `Format ${mimeType} wird im Offline-Modus nur nach PNG/JPEG-Rasterung unterst\xFCtzt.`
  );
}
function normalizeResolution(img) {
  const maxWidth = 1750;
  if (img.width <= maxWidth) return img;
  const scale = maxWidth / img.width;
  const nw = maxWidth;
  const nh = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y / scale));
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / scale));
      const si = (sy * img.width + sx) * 4;
      const di = (y * nw + x) * 4;
      out[di] = img.rgba[si];
      out[di + 1] = img.rgba[si + 1];
      out[di + 2] = img.rgba[si + 2];
      out[di + 3] = img.rgba[si + 3];
    }
  }
  return { width: nw, height: nh, rgba: out };
}
function toGrayscaleAndAdaptiveBin(img) {
  const { width, height, rgba } = img;
  const total = width * height;
  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3] / 255;
    const r = rgba[idx] * a + 255 * (1 - a);
    const g = rgba[idx + 1] * a + 255 * (1 - a);
    const b = rgba[idx + 2] * a + 255 * (1 - a);
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    gray[i] = lum;
    hist[lum]++;
  }
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumBg = 0;
  let weightBg = 0;
  let maxVar = -1;
  let otsu = 160;
  for (let t = 0; t < 256; t++) {
    weightBg += hist[t];
    if (weightBg === 0) continue;
    const weightFg = total - weightBg;
    if (weightFg === 0) break;
    sumBg += t * hist[t];
    const meanBg = sumBg / weightBg;
    const meanFg = (sumAll - sumBg) / weightFg;
    const betweenVar = weightBg * weightFg * (meanBg - meanFg) * (meanBg - meanFg);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      otsu = t;
    }
  }
  const otsuThreshold = Math.max(90, Math.min(215, otsu));
  const w1 = width + 1;
  const integ = new Float64Array(w1 * (height + 1));
  const integSq = new Float64Array(w1 * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    let rowSq = 0;
    const gOff = (y - 1) * width;
    const iOff = y * w1;
    const pOff = (y - 1) * w1;
    for (let x = 1; x <= width; x++) {
      const v = gray[gOff + x - 1];
      rowSum += v;
      rowSq += v * v;
      integ[iOff + x] = integ[pOff + x] + rowSum;
      integSq[iOff + x] = integSq[pOff + x] + rowSq;
    }
  }
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const boxMean = (x0, y0, x1, y1) => {
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    const s = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
    return s / area;
  };
  const qMeans = [
    boxMean(0, 0, halfW, halfH),
    boxMean(halfW, 0, width, halfH),
    boxMean(0, halfH, halfW, height),
    boxMean(halfW, halfH, width, height)
  ];
  const lightingSpread = Math.max(...qMeans) - Math.min(...qMeans);
  const usedAdaptive = lightingSpread > 14;
  const bin = new Uint8Array(total);
  if (!usedAdaptive) {
    for (let i = 0; i < total; i++) {
      bin[i] = gray[i] < otsuThreshold ? 1 : 0;
    }
    return { gray, bin, otsuThreshold, usedAdaptive };
  }
  const rad = Math.max(18, Math.round(Math.min(width, height) * 0.025));
  const k = 0.22;
  const R = 128;
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height, y + rad + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width, x + rad + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
      const sumSq = integSq[y1 * w1 + x1] - integSq[y0 * w1 + x1] - integSq[y1 * w1 + x0] + integSq[y0 * w1 + x0];
      const mean = sum / area;
      const variance = Math.max(0, sumSq / area - mean * mean);
      const std = Math.sqrt(variance);
      if (std < 6 && gray[y * width + x] > otsuThreshold - 20) {
        bin[y * width + x] = 0;
      } else {
        const localThresh = mean * (1 + k * (std / R - 1));
        bin[y * width + x] = gray[y * width + x] < localThresh ? 1 : 0;
      }
    }
  }
  return { gray, bin, otsuThreshold, usedAdaptive };
}
function estimateAndCorrectSkew(bin, width, height) {
  const step = width > 900 ? 2 : 1;
  const cx = width / 2;
  const cy = height / 2;
  let bestAngle = 0;
  let bestEnergy = -1;
  for (let deg = -4; deg <= 4.001; deg += 0.25) {
    const rad2 = deg * Math.PI / 180;
    const sinA2 = Math.sin(rad2);
    const cosA2 = Math.cos(rad2);
    const proj = new Int32Array(height);
    for (let y = 0; y < height; y += step) {
      const off = y * width;
      const dy = y - cy;
      for (let x = 0; x < width; x += step) {
        if (bin[off + x] === 1) {
          const ry = Math.round((x - cx) * sinA2 + dy * cosA2 + cy);
          if (ry >= 0 && ry < height) proj[ry]++;
        }
      }
    }
    let energy = 0;
    for (let y = 0; y < height; y++) {
      energy += proj[y] * proj[y];
    }
    if (energy > bestEnergy) {
      bestEnergy = energy;
      bestAngle = deg;
    }
  }
  if (Math.abs(bestAngle) < 0.3) {
    return { bin, angleDeg: 0 };
  }
  const rotated = new Uint8Array(width * height);
  const rad = -bestAngle * Math.PI / 180;
  const sinA = Math.sin(rad);
  const cosA = Math.cos(rad);
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const dstOff = y * width;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const sx = Math.round(dx * cosA - dy * sinA + cx);
      const sy = Math.round(dx * sinA + dy * cosA + cy);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        rotated[dstOff + x] = bin[sy * width + sx];
      }
    }
  }
  return { bin: rotated, angleDeg: -bestAngle };
}
function detectStaffSystems(bin, width, height) {
  const rowCounts = new Int32Array(height);
  for (let y2 = 0; y2 < height; y2++) {
    let count = 0;
    const offset = y2 * width;
    for (let x = 0; x < width; x++) {
      count += bin[offset + x];
    }
    rowCounts[y2] = count;
  }
  const maxRowCount = Math.max(...rowCounts, 1);
  const lineMinPixels = Math.max(width * 0.25, maxRowCount * 0.45);
  const linePeaks = [];
  let y = 0;
  while (y < height) {
    if (rowCounts[y] >= lineMinPixels) {
      const start = y;
      let weightedSum = 0;
      let weightTotal = 0;
      while (y < height && rowCounts[y] >= lineMinPixels * 0.65) {
        weightedSum += y * rowCounts[y];
        weightTotal += rowCounts[y];
        y++;
      }
      const thickness = y - start;
      if (thickness <= 9) {
        linePeaks.push({
          center: Math.round(weightedSum / Math.max(1, weightTotal)),
          thickness
        });
      }
    } else {
      y++;
    }
  }
  const systems = [];
  let i = 0;
  while (i + 4 < linePeaks.length) {
    const c = linePeaks.slice(i, i + 5).map((p) => p.center);
    const diffs = [c[1] - c[0], c[2] - c[1], c[3] - c[2], c[4] - c[3]];
    const avgGap = diffs.reduce((a, b) => a + b, 0) / 4;
    const validGap = avgGap >= 5 && avgGap <= 45;
    const uniform = diffs.every((d) => Math.abs(d - avgGap) <= Math.max(2.5, avgGap * 0.25));
    if (validGap && uniform) {
      const avgThick = linePeaks.slice(i, i + 5).reduce((a, b) => a + b.thickness, 0) / 5;
      let leftX = width - 1;
      let rightX = 0;
      for (let x = 0; x < width; x++) {
        let hits = 0;
        for (const ly of c) {
          for (let dy = -1; dy <= 1; dy++) {
            const yy = ly + dy;
            if (yy >= 0 && yy < height && bin[yy * width + x] === 1) {
              hits++;
              break;
            }
          }
        }
        if (hits >= 3) {
          if (x < leftX) leftX = x;
          if (x > rightX) rightX = x;
        }
      }
      if (rightX - leftX > width * 0.22) {
        systems.push({
          lines: [c[0], c[1], c[2], c[3], c[4]],
          lineGap: avgGap,
          lineThickness: Math.max(1, avgThick),
          leftX,
          rightX
        });
      }
      i += 5;
    } else {
      i += 1;
    }
  }
  return systems;
}
function removeStaffLines(bin, width, height, systems) {
  const cleaned = new Uint8Array(bin);
  for (const sys of systems) {
    const maxRun = Math.max(2, Math.ceil(sys.lineThickness * 2.15));
    for (const ly of sys.lines) {
      for (let x = sys.leftX; x <= sys.rightX; x++) {
        let localY = ly;
        if (cleaned[localY * width + x] === 0) {
          if (localY > 0 && cleaned[(localY - 1) * width + x] === 1) localY--;
          else if (localY + 1 < height && cleaned[(localY + 1) * width + x] === 1) localY++;
          else continue;
        }
        let top = localY;
        while (top > 0 && cleaned[(top - 1) * width + x] === 1 && localY - top < maxRun + 2) {
          top--;
        }
        let bottom = localY;
        while (bottom < height - 1 && cleaned[(bottom + 1) * width + x] === 1 && bottom - localY < maxRun + 2) {
          bottom++;
        }
        if (bottom - top + 1 <= maxRun) {
          for (let yy = top; yy <= bottom; yy++) {
            cleaned[yy * width + x] = 0;
          }
        }
      }
    }
  }
  return cleaned;
}
function detectBarlines(bin, width, sys, minBarX) {
  const yTop = sys.lines[0];
  const yBot = sys.lines[4];
  const staffHeight = Math.max(1, yBot - yTop);
  const candidates = [];
  const startScanX = minBarX !== void 0 ? Math.max(sys.leftX, Math.round(minBarX)) : sys.leftX;
  for (let x = startScanX; x <= sys.rightX; x++) {
    let ink = 0;
    let longestRun = 0;
    let currentRun = 0;
    let gap = 0;
    for (let y = yTop; y <= yBot; y++) {
      const hasInk = bin[y * width + x] === 1 || x > 0 && bin[y * width + x - 1] === 1 || x + 1 < width && bin[y * width + x + 1] === 1;
      if (hasInk) {
        ink++;
        currentRun++;
        gap = 0;
        if (currentRun > longestRun) longestRun = currentRun;
      } else {
        gap++;
        if (gap <= 1) {
          currentRun++;
        } else {
          currentRun = 0;
        }
      }
    }
    if (ink / staffHeight >= 0.86 && longestRun >= staffHeight * 0.85) {
      candidates.push(x);
    }
  }
  const barlines = [];
  let idx = 0;
  while (idx < candidates.length) {
    const startX = candidates[idx];
    let endX = startX;
    while (idx + 1 < candidates.length && candidates[idx + 1] <= endX + 2) {
      idx++;
      endX = candidates[idx];
    }
    if (endX - startX + 1 <= Math.max(6, sys.lineGap * 0.55)) {
      barlines.push(Math.round((startX + endX) / 2));
    }
    idx++;
  }
  const merged = [];
  for (const bx of barlines) {
    if (merged.length === 0 || bx - merged[merged.length - 1] >= sys.lineGap * 2.5) {
      merged.push(bx);
    }
  }
  return merged;
}
function countRegionInk(img, width, height, x0, y0, x1, y1) {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.min(height - 1, Math.ceil(y1));
  let ink = 0;
  let total = 0;
  for (let y = ys; y <= ye; y++) {
    const off = y * width;
    for (let x = xs; x <= xe; x++) {
      ink += img[off + x];
      total++;
    }
  }
  return { ink, total };
}
function findHeaderClusters(noStaff, width, height, sys, maxSearchX) {
  const y0 = Math.max(0, Math.floor(sys.lines[0] - sys.lineGap * 1.5));
  const y1 = Math.min(height - 1, Math.ceil(sys.lines[4] + sys.lineGap * 1.5));
  const xStart = Math.min(width - 1, sys.leftX + 3);
  const xEnd = Math.min(maxSearchX, Math.round(sys.leftX + sys.lineGap * 16));
  const clusters = [];
  let x = xStart;
  while (x < xEnd) {
    let colInk = 0;
    let minY = y1;
    let maxY = y0;
    for (let y = y0; y <= y1; y++) {
      if (noStaff[y * width + x] === 1) {
        colInk++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (colInk >= 2) {
      const cMinX = x;
      let cMaxX = x;
      let cMinY = minY;
      let cMaxY = maxY;
      let area = colInk;
      let gap = 0;
      x++;
      while (x < xEnd && gap <= 2) {
        let ink = 0;
        let lMinY = y1;
        let lMaxY = y0;
        for (let y = y0; y <= y1; y++) {
          if (noStaff[y * width + x] === 1) {
            ink++;
            if (y < lMinY) lMinY = y;
            if (y > lMaxY) lMaxY = y;
          }
        }
        if (ink >= 1) {
          cMaxX = x;
          if (lMinY < cMinY) cMinY = lMinY;
          if (lMaxY > cMaxY) cMaxY = lMaxY;
          area += ink;
          gap = 0;
        } else {
          gap++;
        }
        x++;
      }
      if (area >= 12 && cMaxX - cMinX >= 2) {
        clusters.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, area });
      }
    } else {
      x++;
    }
  }
  return clusters;
}
function analyzeStaffHeader(noStaff, width, height, sys, firstBarX, isFirstSystem, clefHint) {
  const clusters = findHeaderClusters(noStaff, width, height, sys, firstBarX);
  let clef = clefHint === "bass" ? "bass" : "treble";
  let keyFifths = 0;
  let timeBeats = 4;
  const timeBeatType = 4;
  let headerEndX = Math.round(sys.leftX + sys.lineGap * 4.2);
  if (clusters.length === 0) {
    return { clef, keyFifths, timeBeats, timeBeatType, contentStartX: headerEndX };
  }
  const clefBox = clusters[0];
  if (clefBox.minX > sys.leftX + sys.lineGap * 4.2) {
    return {
      clef: clefHint === "bass" ? "bass" : "treble",
      keyFifths: 0,
      timeBeats: 4,
      timeBeatType: 4,
      contentStartX: sys.leftX + 4
    };
  }
  headerEndX = clefBox.maxX + 2;
  if (clefHint === "auto") {
    const sitsUpperOnly = clefBox.minY >= sys.lines[0] - sys.lineGap * 0.3 && clefBox.maxY <= sys.lines[3] + sys.lineGap * 0.45;
    clef = sitsUpperOnly ? "bass" : "treble";
  }
  const remaining = clusters.slice(1);
  let timeClusterIdx = -1;
  if (isFirstSystem) {
    for (let i = 0; i < Math.min(remaining.length, 8); i++) {
      const c = remaining[i];
      const w = c.maxX - c.minX;
      const h = c.maxY - c.minY;
      const midBand = countRegionInk(
        noStaff,
        width,
        height,
        c.minX,
        sys.lines[2] - 2,
        c.maxX,
        sys.lines[2] + 2
      );
      const topBand = countRegionInk(noStaff, width, height, c.minX, sys.lines[0], c.maxX, sys.lines[2] - 2);
      const botBand = countRegionInk(noStaff, width, height, c.minX, sys.lines[2] + 2, c.maxX, sys.lines[4]);
      const midRatio = midBand.total > 0 ? midBand.ink / midBand.total : 1;
      const topRatio = topBand.total > 0 ? topBand.ink / topBand.total : 0;
      const botRatio = botBand.total > 0 ? botBand.ink / botBand.total : 0;
      if (h >= sys.lineGap * 2.8 && h <= sys.lineGap * 4.6 && w >= sys.lineGap * 0.65 && w <= sys.lineGap * 2.6 && topRatio > 0.14 && botRatio > 0.14 && midRatio < Math.min(topRatio, botRatio) * 0.65) {
        timeClusterIdx = i;
        headerEndX = c.maxX + Math.round(sys.lineGap * 0.45);
        const leftHalf = countRegionInk(
          noStaff,
          width,
          height,
          c.minX,
          sys.lines[0],
          (c.minX + c.maxX) / 2,
          sys.lines[2] - 1
        );
        const rightHalf = countRegionInk(
          noStaff,
          width,
          height,
          (c.minX + c.maxX) / 2,
          sys.lines[0],
          c.maxX,
          sys.lines[2] - 1
        );
        const lRatio = leftHalf.total > 0 ? leftHalf.ink / leftHalf.total : 0;
        const rRatio = rightHalf.total > 0 ? rightHalf.ink / rightHalf.total : 0;
        if (rRatio > lRatio * 1.32) {
          timeBeats = 3;
        } else {
          timeBeats = 4;
        }
        break;
      }
    }
  }
  const keySearchEndIdx = timeClusterIdx >= 0 ? timeClusterIdx : Math.min(remaining.length, 4);
  let sharpCount = 0;
  let flatCount = 0;
  for (let i = 0; i < keySearchEndIdx; i++) {
    const c = remaining[i];
    const w = c.maxX - c.minX;
    const h = c.maxY - c.minY;
    if (w >= sys.lineGap * 0.35 && w <= sys.lineGap * 1.4 && h >= sys.lineGap * 1 && h <= sys.lineGap * 2.9 && c.minX < sys.leftX + sys.lineGap * 8.5) {
      if (timeClusterIdx < 0) {
        if (h > sys.lineGap * 2.7) break;
      }
      const upper = countRegionInk(noStaff, width, height, c.minX, c.minY, c.maxX, (c.minY + c.maxY) / 2);
      const lower = countRegionInk(noStaff, width, height, c.minX, (c.minY + c.maxY) / 2, c.maxX, c.maxY);
      const uR = upper.total > 0 ? upper.ink / upper.total : 0;
      const lR = lower.total > 0 ? lower.ink / lower.total : 0;
      if (lR > uR * 1.45) flatCount++;
      else sharpCount++;
      headerEndX = Math.max(headerEndX, c.maxX + Math.round(sys.lineGap * 0.35));
    } else {
      break;
    }
  }
  if (sharpCount > 0 && flatCount === 0) keyFifths = Math.min(7, sharpCount);
  else if (flatCount > 0 && sharpCount === 0) keyFifths = -Math.min(7, flatCount);
  return {
    clef,
    keyFifths,
    timeBeats,
    timeBeatType,
    contentStartX: Math.min(firstBarX, headerEndX)
  };
}
function detectNoteheadsInMeasure(noStaff, origBin, width, height, sys, mStartX, mEndX) {
  const rx = Math.max(3.2, sys.lineGap * 0.52);
  const ry = Math.max(2.5, sys.lineGap * 0.39);
  const ySearchTop = Math.max(Math.ceil(ry) + 2, Math.floor(sys.lines[0] - sys.lineGap * 2.4));
  const ySearchBot = Math.min(
    height - Math.ceil(ry) - 2,
    Math.ceil(sys.lines[4] + sys.lineGap * 2.4)
  );
  const xStart = Math.max(Math.ceil(rx) + 2, Math.floor(mStartX + 3));
  const xEnd = Math.min(width - Math.ceil(rx) - 2, Math.ceil(mEndX - 4));
  const rawCandidates = [];
  const step = sys.lineGap >= 18 ? 2 : 1;
  for (let cy = ySearchTop; cy <= ySearchBot; cy += step) {
    for (let cx = xStart; cx <= xEnd; cx += step) {
      let innerInk = 0;
      let innerTotal = 0;
      let ringInk = 0;
      let ringTotal = 0;
      const xMin = Math.floor(cx - rx);
      const xMax = Math.ceil(cx + rx);
      const yMin = Math.floor(cy - ry);
      const yMax = Math.ceil(cy + ry);
      for (let y = yMin; y <= yMax; y++) {
        const dy = (y - cy) / ry;
        const off = y * width;
        for (let x = xMin; x <= xMax; x++) {
          const dx = (x - cx) / rx;
          const distSq = dx * dx + dy * dy;
          if (distSq <= 1.05) {
            const val = noStaff[off + x];
            if (distSq <= 0.24) {
              innerInk += val;
              innerTotal++;
            } else {
              ringInk += val;
              ringTotal++;
            }
          }
        }
      }
      if (innerTotal === 0 || ringTotal === 0) continue;
      const innerRatio = innerInk / innerTotal;
      const ringRatio = ringInk / ringTotal;
      const fullRatio = (innerInk + ringInk) / (innerTotal + ringTotal);
      const horizMid = countRegionInk(
        noStaff,
        width,
        height,
        cx - rx * 0.85,
        cy - 1,
        cx + rx * 0.85,
        cy + 1
      );
      const horizFill = horizMid.total > 0 ? horizMid.ink / horizMid.total : 0;
      if (innerRatio >= 0.68 && fullRatio >= 0.6 && horizFill >= 0.48) {
        const above = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.4,
          cy - ry * 1.9,
          cx + rx * 0.4,
          cy - ry * 1.15
        );
        const below = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.4,
          cy + ry * 1.15,
          cx + rx * 0.4,
          cy + ry * 1.9
        );
        const aboveRatio = above.total > 0 ? above.ink / above.total : 1;
        const belowRatio = below.total > 0 ? below.ink / below.total : 1;
        if (aboveRatio < 0.78 || belowRatio < 0.78) {
          rawCandidates.push({
            cx,
            cy,
            kind: "filled",
            score: fullRatio * 100 + innerRatio * 40
          });
        }
      } else if (innerRatio <= 0.36 && ringRatio >= 0.36 && fullRatio >= 0.28) {
        const topArcOrig = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.5,
          cy - ry * 1.15,
          cx + rx * 0.5,
          cy - ry * 0.4
        );
        const botArcOrig = countRegionInk(
          origBin,
          width,
          height,
          cx - rx * 0.5,
          cy + ry * 0.4,
          cx + rx * 0.5,
          cy + ry * 1.15
        );
        const topArcClean = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 0.65,
          cy - ry * 1.05,
          cx + rx * 0.65,
          cy - ry * 0.3
        );
        const botArcClean = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 0.65,
          cy + ry * 0.3,
          cx + rx * 0.65,
          cy + ry * 1.05
        );
        const leftArc = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 1.1,
          cy - ry * 0.5,
          cx - rx * 0.4,
          cy + ry * 0.5
        );
        const rightArc = countRegionInk(
          noStaff,
          width,
          height,
          cx + rx * 0.4,
          cy - ry * 0.5,
          cx + rx * 1.1,
          cy + ry * 0.5
        );
        const topR = topArcOrig.total > 0 ? topArcOrig.ink / topArcOrig.total : 0;
        const botR = botArcOrig.total > 0 ? botArcOrig.ink / botArcOrig.total : 0;
        const topCleanR = topArcClean.total > 0 ? topArcClean.ink / topArcClean.total : 0;
        const botCleanR = botArcClean.total > 0 ? botArcClean.ink / botArcClean.total : 0;
        const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
        const rightR = rightArc.total > 0 ? rightArc.ink / rightArc.total : 0;
        const leftOutside = countRegionInk(
          noStaff,
          width,
          height,
          cx - rx * 1.65,
          cy - ry * 0.4,
          cx - rx * 1.15,
          cy + ry * 0.4
        );
        const rightOutside = countRegionInk(
          noStaff,
          width,
          height,
          cx + rx * 1.15,
          cy - ry * 0.4,
          cx + rx * 1.65,
          cy + ry * 0.4
        );
        const lOutR = leftOutside.total > 0 ? leftOutside.ink / leftOutside.total : 0;
        const rOutR = rightOutside.total > 0 ? rightOutside.ink / rightOutside.total : 0;
        if (topR >= 0.32 && botR >= 0.32 && (topCleanR >= 0.16 || botCleanR >= 0.16) && topCleanR >= 0.08 && botCleanR >= 0.08 && leftR >= 0.28 && rightR >= 0.28 && lOutR < 0.65 && rOutR < 0.65) {
          rawCandidates.push({
            cx,
            cy,
            kind: "hollow",
            score: ringRatio * 100 + (1 - innerRatio) * 30
          });
        }
      }
    }
  }
  rawCandidates.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const cand of rawCandidates) {
    const overlaps = kept.some(
      (k) => Math.abs(k.cx - cand.cx) < sys.lineGap * 0.92 && Math.abs(k.cy - cand.cy) < sys.lineGap * 0.78
    );
    if (!overlaps) {
      kept.push(cand);
    }
  }
  kept.sort((a, b) => a.cx - b.cx);
  return kept;
}
function hasVerticalStem(noStaff, width, height, cx, cy, lineGap) {
  const minStemLen = Math.round(lineGap * 1.75);
  const maxStemScan = Math.round(lineGap * 4.2);
  const rightXStart = Math.round(cx + lineGap * 0.26);
  const rightXEnd = Math.round(cx + lineGap * 0.78);
  let bestUpLen = 0;
  let bestUpX = rightXStart;
  for (let x = rightXStart; x <= rightXEnd && x < width; x++) {
    let len = 0;
    for (let dy = 2; dy <= maxStemScan && cy - dy >= 0; dy++) {
      if (noStaff[(cy - dy) * width + x] === 1) {
        len++;
      } else if (len > 3) {
        if (cy - dy - 1 >= 0 && noStaff[(cy - dy - 1) * width + x] === 1) len++;
        else break;
      }
    }
    if (len > bestUpLen) {
      bestUpLen = len;
      bestUpX = x;
    }
  }
  const leftXStart = Math.round(cx - lineGap * 0.78);
  const leftXEnd = Math.round(cx - lineGap * 0.26);
  let bestDownLen = 0;
  let bestDownX = leftXStart;
  for (let x = Math.max(0, leftXStart); x <= leftXEnd && x < width; x++) {
    let len = 0;
    for (let dy = 2; dy <= maxStemScan && cy + dy < height; dy++) {
      if (noStaff[(cy + dy) * width + x] === 1) {
        len++;
      } else if (len > 3) {
        if (cy + dy + 1 < height && noStaff[(cy + dy + 1) * width + x] === 1) len++;
        else break;
      }
    }
    if (len > bestDownLen) {
      bestDownLen = len;
      bestDownX = x;
    }
  }
  if (bestUpLen >= minStemLen && bestUpLen >= bestDownLen) {
    return {
      hasStem: true,
      direction: "up",
      tipY: Math.max(0, cy - bestUpLen),
      stemX: bestUpX
    };
  }
  if (bestDownLen >= minStemLen) {
    return {
      hasStem: true,
      direction: "down",
      tipY: Math.min(height - 1, cy + bestDownLen),
      stemX: bestDownX
    };
  }
  return { hasStem: false, direction: null, tipY: cy, stemX: cx };
}
function detectBeamOrFlagLevel(noStaff, width, height, stemX, tipY, direction, lineGap) {
  if (!direction) return { level: 0, score: 0 };
  const y0 = direction === "up" ? tipY - 2 : tipY - Math.round(lineGap * 1.15);
  const y1 = direction === "up" ? tipY + Math.round(lineGap * 1.15) : tipY + 2;
  const rightBox = countRegionInk(
    noStaff,
    width,
    height,
    stemX + 1,
    y0,
    stemX + Math.round(lineGap * 1.05),
    y1
  );
  const leftBox = countRegionInk(
    noStaff,
    width,
    height,
    stemX - Math.round(lineGap * 1.05),
    y0,
    stemX - 1,
    y1
  );
  const rightRatio = rightBox.total > 0 ? rightBox.ink / rightBox.total : 0;
  const leftRatio = leftBox.total > 0 ? leftBox.ink / leftBox.total : 0;
  const maxRatio = Math.max(rightRatio, leftRatio);
  const maxInk = Math.max(rightBox.ink, leftBox.ink);
  if (maxRatio < 0.085 || maxInk < 7) return { level: 0, score: maxRatio };
  const checkX = rightRatio >= leftRatio ? stemX + Math.round(lineGap * 0.45) : stemX - Math.round(lineGap * 0.45);
  if (checkX >= 0 && checkX < width) {
    let transitions = 0;
    let inInk = false;
    for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
      const val = noStaff[y * width + checkX] === 1;
      if (val && !inInk) {
        transitions++;
        inInk = true;
      } else if (!val) {
        inInk = false;
      }
    }
    if (transitions >= 2 && maxRatio >= 0.25) return { level: 2, score: maxRatio };
  }
  return { level: 1, score: maxRatio };
}
function hasAugmentationDot(noStaff, width, height, cx, cy, lineGap, stemDirection) {
  const xStart = Math.round(cx + (stemDirection === "up" ? lineGap * 0.88 : lineGap * 0.68));
  const xEnd = Math.round(cx + lineGap * 1.45);
  const yStart = Math.round(cy - lineGap * 0.42);
  const yEnd = Math.round(cy + lineGap * 0.35);
  const region = countRegionInk(noStaff, width, height, xStart, yStart, xEnd, yEnd);
  if (region.total === 0 || region.ink < 4) return false;
  const ratio = region.ink / region.total;
  if (ratio < 0.05 || ratio > 0.45) return false;
  const above = countRegionInk(
    noStaff,
    width,
    height,
    xStart,
    yStart - Math.round(lineGap * 0.8),
    xEnd,
    yStart - 2
  );
  const below = countRegionInk(
    noStaff,
    width,
    height,
    xStart,
    yEnd + 2,
    xEnd,
    yEnd + Math.round(lineGap * 0.8)
  );
  const aboveR = above.total > 0 ? above.ink / above.total : 0;
  const belowR = below.total > 0 ? below.ink / below.total : 0;
  return aboveR < 0.12 && belowR < 0.12;
}
function detectLocalAccidental(noStaff, width, height, cx, cy, lineGap) {
  const accBox = countRegionInk(
    noStaff,
    width,
    height,
    cx - lineGap * 1.6,
    cy - lineGap * 0.9,
    cx - lineGap * 0.75,
    cy + lineGap * 0.9
  );
  const ratio = accBox.total > 0 ? accBox.ink / accBox.total : 0;
  if (ratio < 0.18 || accBox.ink < 10) return void 0;
  const upper = countRegionInk(
    noStaff,
    width,
    height,
    cx - lineGap * 1.55,
    cy - lineGap * 0.85,
    cx - lineGap * 0.8,
    cy
  );
  const lower = countRegionInk(
    noStaff,
    width,
    height,
    cx - lineGap * 1.55,
    cy,
    cx - lineGap * 0.8,
    cy + lineGap * 0.85
  );
  const uR = upper.total > 0 ? upper.ink / upper.total : 0;
  const lR = lower.total > 0 ? lower.ink / lower.total : 0;
  if (lR > uR * 1.5) return -1;
  return 1;
}
function runClassicalOfflineOmr(buffer, mimeType, options = {}) {
  const decoded = decodeImageBuffer(buffer, mimeType);
  const img = normalizeResolution(decoded);
  const { bin: rawBin, otsuThreshold, usedAdaptive } = toGrayscaleAndAdaptiveBin(img);
  const { bin, angleDeg } = estimateAndCorrectSkew(rawBin, img.width, img.height);
  const systems = detectStaffSystems(bin, img.width, img.height);
  if (systems.length === 0) {
    throw new Error(
      "Es konnten keine 5-linigen Notensysteme erkannt werden. Bitte achte auf ausreichenden Kontrast und klare Notenlinien."
    );
  }
  const noStaff = removeStaffLines(bin, img.width, img.height, systems);
  const firstSys = systems[0];
  const firstBars = detectBarlines(bin, img.width, firstSys);
  const firstBarAfterHeader = firstBars.find((bx) => bx > firstSys.leftX + firstSys.lineGap * 6) ?? firstSys.rightX;
  const headerInfo = analyzeStaffHeader(
    noStaff,
    img.width,
    img.height,
    firstSys,
    firstBarAfterHeader,
    true,
    options.clefHint ?? "auto"
  );
  const measures = [];
  let measureCounter = 1;
  let totalDetectedNotes = 0;
  systems.forEach((sys, sysIdx) => {
    const barlines = detectBarlines(bin, img.width, sys);
    let headerSkipX = headerInfo.contentStartX;
    if (sysIdx > 0) {
      const firstBarSys = barlines.find((bx) => bx > sys.leftX + sys.lineGap * 4) ?? sys.rightX;
      const sysHeader = analyzeStaffHeader(
        noStaff,
        img.width,
        img.height,
        sys,
        firstBarSys,
        false,
        headerInfo.clef
      );
      headerSkipX = sysHeader.contentStartX;
    }
    const interiorBars = barlines.filter((bx) => bx > headerSkipX + sys.lineGap * 1.4);
    if (interiorBars.length === 0 || interiorBars[interiorBars.length - 1] < sys.rightX - sys.lineGap * 1.5) {
      interiorBars.push(sys.rightX);
    }
    let prevX = headerSkipX;
    for (const endX of interiorBars) {
      if (endX - prevX < sys.lineGap * 1.8) {
        prevX = endX;
        continue;
      }
      const candidates = detectNoteheadsInMeasure(
        noStaff,
        bin,
        img.width,
        img.height,
        sys,
        prevX,
        endX
      );
      const groupedNotes = [];
      const flagScores = [];
      let cIdx = 0;
      while (cIdx < candidates.length) {
        const primary = candidates[cIdx];
        const chordGroup = [primary];
        while (cIdx + 1 < candidates.length && Math.abs(candidates[cIdx + 1].cx - primary.cx) < sys.lineGap * 0.45) {
          cIdx++;
          chordGroup.push(candidates[cIdx]);
        }
        const stem = hasVerticalStem(
          noStaff,
          img.width,
          img.height,
          primary.cx,
          primary.cy,
          sys.lineGap
        );
        if (primary.kind === "hollow") {
          const sharesColumnWithFilled = candidates.some(
            (other) => other.kind === "filled" && Math.abs(other.cx - primary.cx) < sys.lineGap * 1.15 && Math.abs(other.cy - primary.cy) >= sys.lineGap * 0.8
          );
          if (sharesColumnWithFilled) {
            cIdx++;
            continue;
          }
        }
        if (primary.kind === "hollow" && !stem.hasStem) {
          if (candidates.length > 2 || primary.cy < sys.lines[0] - sys.lineGap * 1.2 || primary.cy > sys.lines[4] + sys.lineGap * 1.2) {
            cIdx++;
            continue;
          }
        }
        if (primary.kind === "filled" && !stem.hasStem) {
          cIdx++;
          continue;
        }
        if (primary.cy > sys.lines[4] + sys.lineGap * 1.15 && !(stem.direction === "up" && stem.tipY <= sys.lines[4] + 3)) {
          cIdx++;
          continue;
        }
        if (primary.cy < sys.lines[0] - sys.lineGap * 1.15 && !(stem.direction === "down" && stem.tipY >= sys.lines[0] - 3)) {
          cIdx++;
          continue;
        }
        const beamInfo = detectBeamOrFlagLevel(
          noStaff,
          img.width,
          img.height,
          stem.stemX,
          stem.tipY,
          stem.direction,
          sys.lineGap
        );
        const dotted = hasAugmentationDot(
          noStaff,
          img.width,
          img.height,
          primary.cx,
          primary.cy,
          sys.lineGap,
          stem.direction
        );
        const localAlter = detectLocalAccidental(
          noStaff,
          img.width,
          img.height,
          primary.cx,
          primary.cy,
          sys.lineGap
        );
        let noteType = "quarter";
        if (primary.kind === "hollow") {
          noteType = stem.hasStem ? "half" : "whole";
        } else if (beamInfo.level === 2) {
          noteType = "16th";
        } else if (beamInfo.level === 1) {
          noteType = "eighth";
        } else {
          noteType = "quarter";
        }
        const primaryPos = Math.round((sys.lines[4] - primary.cy) / (sys.lineGap / 2));
        const primaryPitch = staffPosToPitch(
          primaryPos,
          headerInfo.clef,
          headerInfo.keyFifths,
          localAlter
        );
        const extraPitches = chordGroup.slice(1).map((cp) => {
          const pos = Math.round((sys.lines[4] - cp.cy) / (sys.lineGap / 2));
          return staffPosToPitch(pos, headerInfo.clef, headerInfo.keyFifths);
        });
        const dots = dotted ? 1 : 0;
        groupedNotes.push({
          id: `cv-m${measureCounter}-n${groupedNotes.length + 1}`,
          isRest: false,
          pitch: primaryPitch,
          chordPitches: extraPitches.length > 0 ? extraPitches : void 0,
          type: noteType,
          dots,
          durationBeats: noteTypeToBeats(noteType, dots)
        });
        flagScores.push(beamInfo.score);
        totalDetectedNotes++;
        cIdx++;
      }
      if (groupedNotes.length === 0) {
        groupedNotes.push({
          id: `cv-m${measureCounter}-rest`,
          isRest: true,
          type: "whole",
          durationBeats: headerInfo.timeBeats
        });
        flagScores.push(0);
      }
      if (options.autoQuantize !== false) {
        let sum = groupedNotes.reduce((acc, n) => acc + n.durationBeats, 0);
        if (sum > headerInfo.timeBeats + 0.25) {
          for (let q = 0; q < groupedNotes.length && sum > headerInfo.timeBeats + 0.25; q++) {
            const note = groupedNotes[q];
            if (note.type === "quarter" && !note.dots && (flagScores[q] >= 0.03 || q > 0 && groupedNotes[q - 1].dots)) {
              note.type = "eighth";
              note.durationBeats = noteTypeToBeats("eighth", 0);
              sum = groupedNotes.reduce((acc, n) => acc + n.durationBeats, 0);
            }
          }
        }
      }
      const beatSum = groupedNotes.reduce((acc, n) => acc + n.durationBeats, 0);
      const isPickup = measures.length === 0 && groupedNotes.some((n) => !n.isRest) && beatSum > 0 && beatSum < headerInfo.timeBeats - 0.01;
      const beatDiff = Math.abs(beatSum - headerInfo.timeBeats);
      const confidence = isPickup ? 96 : beatDiff < 0.01 ? 97 : beatDiff <= 0.5 ? 85 : beatDiff <= 1 ? 70 : 54;
      measures.push({
        number: isPickup ? 0 : measureCounter,
        notes: groupedNotes,
        confidence,
        isPickup: isPickup || void 0,
        implicit: isPickup || void 0,
        noteHint: isPickup ? `Auftakt (${beatSum} / ${headerInfo.timeBeats} Schl\xE4ge)` : beatDiff >= 0.01 ? `Erkannte Schlagzahl ${beatSum} (erwartet ${headerInfo.timeBeats})` : void 0
      });
      if (!isPickup) {
        measureCounter++;
      }
      prevX = endX;
    }
  });
  if (measures.length >= 2 && measures[0].isPickup) {
    const last = measures[measures.length - 1];
    const lastSum = last.notes.reduce((acc, n) => acc + n.durationBeats, 0);
    if (lastSum > 0 && lastSum < headerInfo.timeBeats - 0.01) {
      last.implicit = true;
      last.confidence = Math.max(last.confidence, 94);
      last.noteHint = `Schlusstakt zum Auftakt (${lastSum} / ${headerInfo.timeBeats} Schl\xE4ge)`;
    }
  }
  const cleanTitle = (options.filename || "Offline-Erkennung").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  const scoreData = {
    title: cleanTitle || "Offline-Erkennung",
    composer: "Lokal erkannt (Classical CV v2)",
    tempoBpm: 112,
    keyFifths: headerInfo.keyFifths,
    timeBeats: headerInfo.timeBeats,
    timeBeatType: headerInfo.timeBeatType,
    clef: headerInfo.clef,
    measures
  };
  const musicXml = buildMusicXml(scoreData);
  const avgGap = systems.reduce((sum, s) => sum + s.lineGap, 0) / Math.max(1, systems.length);
  return {
    ...scoreData,
    musicXml,
    sourceFilename: options.filename,
    diagnostics: [
      `100% lokale Bilderkennung ohne KI-Modelle (${img.width}\xD7${img.height} px \xB7 ${usedAdaptive ? "Sauvola-Lokaladaptiv" : `Otsu-Schwellwert ${otsuThreshold}/255`}${angleDeg !== 0 ? ` \xB7 Schr\xE4glagen-Korrektur ${angleDeg.toFixed(2)}\xB0` : ""}).`,
      `${systems.length} Notensystem(e) erkannt (\xD8 ${avgGap.toFixed(1)} px Linienabstand \xB7 Taktart ${headerInfo.timeBeats}/${headerInfo.timeBeatType} \xB7 ${headerInfo.keyFifths} Vorzeichen).`,
      `${measures.length} Takte segmentiert, ${totalDetectedNotes} Notenereignisse klassifiziert.`
    ]
  };
}

// src/omr/guidedClassicalOmr.ts
var import_pngjs2 = __toESM(require_png(), 1);
var import_jpeg_js2 = __toESM(require_jpeg_js(), 1);
import crypto from "node:crypto";

// src/utils/lyricSyllableParser.ts
var DASH_CHARS_REGEX = /[\u2010\u2011\u2012\u2013\u2014\u2212]/g;
function normalizeLyricToken(raw) {
  return (raw ?? "").replace(DASH_CHARS_REGEX, "-").replace(/[|¦]/g, "").replace(/\s+/g, " ").trim();
}
function formatLyricRawText(text, syllabic, extend = false) {
  const clean = text.trim();
  let out = clean;
  if (syllabic === "begin" || syllabic === "middle") out = `${clean}-`;
  if (extend) out = `${out}_`;
  return out;
}
function formatLyricDisplayText(text, syllabic, extend = false) {
  const clean = text.trim();
  let out = clean;
  if (syllabic === "begin" || syllabic === "middle") out = `${clean}-`;
  if (extend) out = `${out}_`;
  return out;
}
function getLyricNoteSlotsForSystem(systemId, noteheads, avgGap = 12) {
  const sysNotes = noteheads.filter((n) => n.systemId === systemId).sort((a, b) => a.x - b.x || a.y - b.y);
  if (sysNotes.length === 0) return [];
  const mergeTolX = Math.max(5, avgGap * 0.65);
  const groups = [];
  for (const nh of sysNotes) {
    const prev = groups[groups.length - 1];
    if (prev && Math.abs(nh.x - prev.notes[0].x) <= mergeTolX) {
      prev.notes.push(nh);
    } else {
      groups.push({ notes: [nh] });
    }
  }
  return groups.map((g, idx) => {
    const primaryVoice = g.notes.find((n) => !n.voices || n.voices.includes(1) || n.voice === "v1" || n.voice === "upper") ?? g.notes[0];
    const bottomNote = g.notes.reduce((acc, cur) => cur.y > acc.y ? cur : acc, g.notes[0]);
    const avgX = Math.round(g.notes.reduce((s, n) => s + n.x, 0) / g.notes.length);
    return {
      slotIndex: idx,
      systemId,
      x: avgX,
      anchorNoteId: primaryVoice.id,
      anchorY: Math.round(bottomNote.y),
      noteIds: g.notes.map((n) => n.id)
    };
  });
}
function formatLyricRowLabel(verses = [1], repeats = [], explicitLabel) {
  if (explicitLabel && explicitLabel.trim()) return explicitLabel.trim();
  const cleanVerses = Array.from(
    new Set(verses.filter((v) => Number.isFinite(v) && v >= 1))
  ).sort((a, b) => a - b);
  const cleanRepeats = Array.from(
    new Set(repeats.filter((r) => Number.isFinite(r) && r >= 1))
  ).sort((a, b) => a - b);
  let versePart = "";
  if (cleanVerses.length === 1) {
    versePart = `${cleanVerses[0]}.`;
  } else if (cleanVerses.length > 1) {
    const isContiguous = cleanVerses.length >= 3 && cleanVerses[cleanVerses.length - 1] - cleanVerses[0] === cleanVerses.length - 1;
    versePart = isContiguous ? `${cleanVerses[0]}.\u2013${cleanVerses[cleanVerses.length - 1]}.` : cleanVerses.map((v) => `${v}.`).join("+");
  }
  let repeatPart = "";
  if (cleanRepeats.length > 0) {
    repeatPart = `${cleanRepeats.map((r) => `${r}.`).join("+")} Mal`;
  }
  if (versePart && repeatPart) return `${versePart} (${repeatPart})`;
  if (versePart) return versePart;
  if (repeatPart) return repeatPart;
  return "1.";
}
function resolveRowSyllabics(items) {
  const sorted = [...items].sort((a, b) => a.x - b.x);
  let prevContinuesWord = false;
  return sorted.map((item) => {
    const normalized = normalizeLyricToken(item.rawText || item.text);
    const hasLeadingDash = normalized.startsWith("-");
    const hasTrailingDash = normalized.replace(/_+$/, "").endsWith("-");
    const extend = Boolean(item.extend || normalized.endsWith("_"));
    const core = normalized.replace(/^[-_]+/, "").replace(/[-_]+$/, "").trim() || item.text.trim();
    let syllabic;
    if (hasTrailingDash) {
      syllabic = prevContinuesWord ? "middle" : "begin";
    } else if (prevContinuesWord || hasLeadingDash) {
      syllabic = "end";
    } else {
      syllabic = "single";
    }
    prevContinuesWord = syllabic === "begin" || syllabic === "middle";
    const rawText = formatLyricRawText(core, syllabic, extend);
    const displayText = formatLyricDisplayText(core, syllabic, extend);
    return {
      ...item,
      text: core,
      syllabic,
      extend: extend || void 0,
      rawText,
      displayText
    };
  });
}
function splitLyricTextIntoSyllables(raw) {
  const normalized = normalizeLyricToken(raw);
  if (!normalized) return [];
  const result = [];
  const words = normalized.split(/\s+/).filter(Boolean);
  for (const word of words) {
    if (/^-+$/.test(word)) {
      if (result.length > 0) {
        result[result.length - 1].hasTrailingDash = true;
      }
      continue;
    }
    if (/^_+$/.test(word)) {
      if (result.length > 0) {
        result[result.length - 1].extend = true;
      }
      continue;
    }
    let wordExtend = false;
    let working = word;
    if (working.endsWith("_") && working.length > 1) {
      wordExtend = true;
      working = working.slice(0, -1);
    }
    working = working.replace(/^-+/, "");
    if (!working) continue;
    const endsWithDash = /-+$/.test(working);
    const segments = working.split(/-+/).filter((s) => s.length > 0);
    if (segments.length === 0) continue;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i].trim();
      if (!seg) continue;
      const isLast = i === segments.length - 1;
      const hasTrailingDash = !isLast || endsWithDash;
      result.push({
        text: seg,
        hasTrailingDash,
        extend: isLast && wordExtend
      });
    }
  }
  return result;
}

// src/utils/guidedScoreBuilder.ts
var STEPS2 = ["C", "D", "E", "F", "G", "A", "B"];
var SHARP_ORDER2 = ["F", "C", "G", "D", "A", "E", "B"];
var FLAT_ORDER2 = ["B", "E", "A", "D", "G", "C", "F"];
function staffPosToPitch2(pos, clef, keyFifths, localAccidental = "none") {
  const baseDiatonic = clef === "bass" ? 18 : clef === "alto" ? 24 : 30;
  const diatonic = baseDiatonic + pos;
  const octave = Math.floor(diatonic / 7);
  const stepIdx = (diatonic % 7 + 7) % 7;
  const step = STEPS2[stepIdx];
  let alter = 0;
  if (localAccidental === "sharp") alter = 1;
  else if (localAccidental === "flat") alter = -1;
  else if (localAccidental === "natural") alter = 0;
  else if (keyFifths > 0 && SHARP_ORDER2.slice(0, keyFifths).includes(step)) alter = 1;
  else if (keyFifths < 0 && FLAT_ORDER2.slice(0, Math.abs(keyFifths)).includes(step)) alter = -1;
  return { step, alter, octave };
}
function getSystemGeometryAtX(sys, x) {
  const span = Math.max(1, sys.rightX - sys.leftX);
  const t = Math.max(0, Math.min(1, (x - sys.leftX) / span));
  const topY = sys.leftTopY + (sys.rightTopY - sys.leftTopY) * t;
  const bottomY = sys.leftBottomY + (sys.rightBottomY - sys.leftBottomY) * t;
  const lineGap = Math.max(4, (bottomY - topY) / 4);
  const lines = [
    topY,
    topY + lineGap,
    topY + lineGap * 2,
    topY + lineGap * 3,
    bottomY
  ];
  return { topY, bottomY, lineGap, lines };
}
function yToStaffPos(sys, x, y) {
  const { bottomY, lineGap } = getSystemGeometryAtX(sys, x);
  const raw = Math.round((bottomY - y) / (lineGap / 2));
  return Math.max(-8, Math.min(16, raw));
}
function staffPosToY(sys, x, staffPos) {
  const { bottomY, lineGap } = getSystemGeometryAtX(sys, x);
  return bottomY - staffPos * (lineGap / 2);
}
function deriveNoteType(fill, stemDirection, beamLevel) {
  if (fill === "hollow") {
    return stemDirection === "none" ? "whole" : "half";
  }
  if (beamLevel === 4) return "64th";
  if (beamLevel === 3) return "32nd";
  if (beamLevel === 2) return "16th";
  if (beamLevel === 1) return "eighth";
  return "quarter";
}
function getNoteheadVoices(nh) {
  if (nh.voices && nh.voices.length > 0) {
    return Array.from(new Set(nh.voices)).sort((a, b) => a - b);
  }
  if (nh.voice === "both") return [1, 2];
  if (nh.voice === 2) return [2];
  if (nh.stemDirection === "both") return [1, 2];
  return [1];
}
function voicesToLegacyVoice(voices) {
  const hasUp = voices.some((v) => v === 1 || v === 3);
  const hasDown = voices.some((v) => v === 2 || v === 4);
  if (hasUp && hasDown) return "both";
  if (hasDown) return 2;
  return 1;
}
function getNoteheadVoice(nh) {
  return voicesToLegacyVoice(getNoteheadVoices(nh));
}
function getNoteheadStemX(nh, side, lineGap) {
  const rx = Math.max(4.5, lineGap * 0.54);
  if (side === "up") {
    return nh.upStemSide === "left" ? nh.x - rx * 0.9 : nh.x + rx * 0.9;
  }
  return nh.downStemSide === "right" ? nh.x + rx * 0.9 : nh.x - rx * 0.9;
}
function getEffectiveNoteRhythmForGroup(nh, voiceOrTrack) {
  const effStem = nh.stemDirection === "both" ? voiceOrTrack === 2 || voiceOrTrack === 4 ? "down" : "up" : nh.stemDirection;
  const effBeam = nh.stemDirection === "both" && (voiceOrTrack === 2 || voiceOrTrack === 4) ? nh.downBeamLevel ?? nh.beamLevel : nh.beamLevel;
  return {
    stemSide: effStem,
    noteType: deriveNoteType(nh.fill, effStem, effBeam),
    dots: nh.dots
  };
}
function belongsToChordGroup(cand, chordGroup, voiceOrTrack, avgGap) {
  const primary = chordGroup[0];
  if (Math.abs(cand.x - primary.x) < avgGap * 0.52) {
    return true;
  }
  if (Math.abs(cand.x - primary.x) > avgGap * 1.6) {
    return false;
  }
  const primaryRhythm = getEffectiveNoteRhythmForGroup(primary, voiceOrTrack);
  const candRhythm = getEffectiveNoteRhythmForGroup(cand, voiceOrTrack);
  if (candRhythm.noteType !== primaryRhythm.noteType || candRhythm.dots !== primaryRhythm.dots) {
    return false;
  }
  if (candRhythm.stemSide !== "none" && candRhythm.stemSide === primaryRhythm.stemSide) {
    const side = candRhythm.stemSide;
    const candStemX = getNoteheadStemX(cand, side, avgGap);
    if (chordGroup.some(
      (member) => Math.abs(candStemX - getNoteheadStemX(member, side, avgGap)) <= avgGap * 0.58
    )) {
      return true;
    }
  }
  return chordGroup.some(
    (member) => Math.abs(cand.x - member.x) <= avgGap * 1.42 && Math.abs(cand.staffPos - member.staffPos) <= 1
  );
}
function getRestVoices(r) {
  if (r.voices && r.voices.length > 0) {
    return Array.from(new Set(r.voices)).sort((a, b) => a - b);
  }
  if (r.voice === "both") return [1, 2];
  if (r.voice === 2) return [2];
  return [1];
}
function getRestVoice(r) {
  return voicesToLegacyVoice(getRestVoices(r));
}
function getArcVoices(arc) {
  if (arc.voices && arc.voices.length > 0) {
    return Array.from(new Set(arc.voices)).sort((a, b) => a - b);
  }
  if (arc.voice === "both") return [1, 2];
  if (arc.voice === 2) return [2];
  return [1];
}
function getSystemKeyFifths(systemId, keyBoxes, fallbackKeyFifths) {
  const box = keyBoxes?.find((kb) => kb.systemId === systemId);
  if (box && typeof box.fifths === "number" && Number.isFinite(box.fifths)) {
    return box.fifths;
  }
  return fallbackKeyFifths;
}
function recomputeGuidedNoteheads(noteheads, systems, clefs, keyFifths, keyBoxes) {
  return noteheads.map((nh) => {
    const sys = systems.find((s) => s.id === nh.systemId);
    const clef = clefs.find((c) => c.systemId === nh.systemId)?.clef ?? "treble";
    const sysFifths = getSystemKeyFifths(nh.systemId, keyBoxes, keyFifths);
    const noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
    const durationBeats = noteTypeToBeats(noteType, nh.dots);
    const clampedX = sys ? Math.max(sys.leftX, Math.min(sys.rightX, nh.x)) : nh.x;
    const y = sys ? staffPosToY(sys, clampedX, nh.staffPos) : nh.y;
    const preliminaryPitch = staffPosToPitch2(nh.staffPos, "treble", 0, "none");
    const finalPitch = staffPosToPitch2(nh.staffPos, clef, sysFifths, nh.localAccidental);
    return {
      ...nh,
      x: clampedX,
      y,
      noteType,
      durationBeats,
      preliminaryPitch,
      finalPitch
    };
  });
}
function detachNoteheadsFromBeams(beams, noteIds, systems, noteheads, sides = ["up", "down"]) {
  const sideSet = new Set(sides);
  const noteMap = new Map(noteheads.map((n) => [n.id, n]));
  const sysMap = new Map(systems.map((s) => [s.id, s]));
  const out = [];
  for (const bm of beams) {
    if (!sideSet.has(bm.stemSide)) {
      out.push(bm);
      continue;
    }
    const keptIds = bm.noteIds.filter((id) => !noteIds.has(id));
    if (keptIds.length < 2) continue;
    const sys = sysMap.get(bm.systemId);
    const members = keptIds.map((id) => noteMap.get(id)).filter((n) => Boolean(n && n.systemId === bm.systemId)).sort((a, b) => a.x - b.x);
    if (!sys || members.length < 2) continue;
    const first = members[0];
    const last = members[members.length - 1];
    const firstG = getSystemGeometryAtX(sys, first.x).lineGap;
    const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
    const nextStartX = Math.round(getNoteheadStemX(first, bm.stemSide, firstG));
    const nextEndX = Math.round(getNoteheadStemX(last, bm.stemSide, lastG));
    const oldSpan = bm.endX - bm.startX;
    const yAt = (x) => {
      const t = Math.abs(oldSpan) > 1 ? (x - bm.startX) / oldSpan : 0;
      return Math.round(bm.startY + (bm.endY - bm.startY) * t);
    };
    out.push({
      ...bm,
      noteIds: members.map((m) => m.id),
      startX: nextStartX,
      endX: nextEndX,
      startY: yAt(nextStartX),
      endY: yAt(nextEndX)
    });
  }
  return out;
}
function reconcileBeamsAndNoteheads(noteheads, beams, systems, clefs, keyFifths, keyBoxes) {
  const sysMap = new Map(systems.map((s) => [s.id, s]));
  const noteMap = new Map(noteheads.map((n) => [n.id, n]));
  const claimedUp = /* @__PURE__ */ new Set();
  const claimedDown = /* @__PURE__ */ new Set();
  const patchById = /* @__PURE__ */ new Map();
  const nextBeams = [];
  for (const bm of beams) {
    const sys = sysMap.get(bm.systemId);
    if (!sys) continue;
    const claimed = bm.stemSide === "up" ? claimedUp : claimedDown;
    const seen = /* @__PURE__ */ new Set();
    const members = bm.noteIds.filter((id) => {
      if (seen.has(id) || claimed.has(id)) return false;
      seen.add(id);
      return true;
    }).map((id) => noteMap.get(id)).filter(
      (n) => Boolean(n && n.systemId === bm.systemId && n.fill === "filled")
    ).sort((a, b) => a.x - b.x);
    if (members.length < 2) continue;
    members.forEach((m) => claimed.add(m.id));
    const first = members[0];
    const last = members[members.length - 1];
    const firstG = getSystemGeometryAtX(sys, first.x).lineGap;
    const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
    const nextStartX = Math.round(getNoteheadStemX(first, bm.stemSide, firstG));
    const nextEndX = Math.round(getNoteheadStemX(last, bm.stemSide, lastG));
    let nextStartY = bm.startY;
    let nextEndY = bm.endY;
    const spanX = Math.max(1, nextEndX - nextStartX);
    for (const nh of members) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const sx = getNoteheadStemX(nh, bm.stemSide, g);
      const t = Math.abs(spanX) > 1 ? (sx - nextStartX) / spanX : 0;
      const lineY = nextStartY + (nextEndY - nextStartY) * t;
      if (bm.stemSide === "up") {
        const maxY = Math.round(nh.y - g * 1.25);
        if (lineY > maxY) {
          const shift = Math.ceil(lineY - maxY);
          nextStartY -= shift;
          nextEndY -= shift;
        }
      } else {
        const minY = Math.round(nh.y + g * 1.25);
        if (lineY < minY) {
          const shift = Math.ceil(minY - lineY);
          nextStartY += shift;
          nextEndY += shift;
        }
      }
    }
    for (const nh of members) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const sx = getNoteheadStemX(nh, bm.stemSide, g);
      const t = Math.abs(spanX) > 1 ? (sx - nextStartX) / spanX : 0;
      const lineY = nextStartY + (nextEndY - nextStartY) * t;
      const len = Math.max(Math.round(g * 1.25), Math.round(Math.abs(lineY - nh.y)));
      const prevPatch = patchById.get(nh.id) ?? {};
      const effectiveDir = prevPatch.stemDirection ?? nh.stemDirection;
      if (bm.stemSide === "up") {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: effectiveDir === "both" || effectiveDir === "down" ? effectiveDir === "down" ? "both" : effectiveDir : "up",
          stemLength: len,
          beamLevel: bm.beamLevel
        });
      } else if (effectiveDir === "both" || effectiveDir === "up") {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: "both",
          downStemLength: len,
          downBeamLevel: bm.beamLevel,
          voice: "both"
        });
      } else {
        patchById.set(nh.id, {
          ...prevPatch,
          stemDirection: "down",
          stemLength: len,
          beamLevel: bm.beamLevel
        });
      }
    }
    nextBeams.push({
      ...bm,
      noteIds: members.map((m) => m.id),
      startX: nextStartX,
      startY: nextStartY,
      endX: nextEndX,
      endY: nextEndY
    });
  }
  const mergedNotes = noteheads.map((nh) => {
    const patch = patchById.get(nh.id);
    return patch ? { ...nh, ...patch } : nh;
  });
  return {
    noteheads: recomputeGuidedNoteheads(mergedNotes, systems, clefs, keyFifths, keyBoxes),
    beams: nextBeams
  };
}
function mergeArcEndpointState(prev, next) {
  if (!prev) return next;
  if (prev === "continue") return "continue";
  if (prev === next) return prev;
  return "continue";
}
function buildVoiceTimeline(notes, rests, voice, sysClef, keyFifths, avgGap, arcs = [], staffNum) {
  const tieMap = /* @__PURE__ */ new Map();
  const slurMap = /* @__PURE__ */ new Map();
  for (const arc of arcs) {
    const arcVoices = getArcVoices(arc);
    if (!arcVoices.includes(voice)) continue;
    const targetMap = arc.kind === "tie" ? tieMap : slurMap;
    targetMap.set(arc.startNoteId, mergeArcEndpointState(targetMap.get(arc.startNoteId), "start"));
    targetMap.set(arc.endNoteId, mergeArcEndpointState(targetMap.get(arc.endNoteId), "stop"));
  }
  const voiceNotes = notes.filter((n) => getNoteheadVoices(n).includes(voice)).sort((a, b) => a.x - b.x);
  const voiceRests = rests.filter((r) => getRestVoices(r).includes(voice)).sort((a, b) => a.x - b.x);
  const timeline = [];
  let i = 0;
  while (i < voiceNotes.length) {
    const primary = voiceNotes[i];
    const chordGroup = [primary];
    while (i + 1 < voiceNotes.length && belongsToChordGroup(voiceNotes[i + 1], chordGroup, voice, avgGap)) {
      i++;
      chordGroup.push(voiceNotes[i]);
    }
    const effectiveStem = primary.stemDirection === "both" ? voice === 1 || voice === 3 ? "up" : "down" : primary.stemDirection;
    const effectiveBeam = primary.stemDirection === "both" && (voice === 2 || voice === 4) ? primary.downBeamLevel ?? primary.beamLevel : primary.beamLevel;
    const noteType = deriveNoteType(primary.fill, effectiveStem, effectiveBeam);
    const durationBeats = noteTypeToBeats(noteType, primary.dots);
    const mainPitch = primary.finalPitch ?? staffPosToPitch2(primary.staffPos, sysClef, keyFifths, primary.localAccidental);
    const extraPitches = chordGroup.slice(1).map((cn) => {
      return cn.finalPitch ?? staffPosToPitch2(cn.staffPos, sysClef, keyFifths, cn.localAccidental);
    });
    let groupTie;
    let groupSlur;
    for (const cg of chordGroup) {
      const t = tieMap.get(cg.id);
      if (t) {
        groupTie = t === "continue" ? "continue" : mergeArcEndpointState(groupTie, t);
      }
      const s = slurMap.get(cg.id);
      if (s) {
        groupSlur = s === "continue" ? "continue" : mergeArcEndpointState(groupSlur, s);
      }
    }
    const isUnisonBoth = getNoteheadVoice(primary) === "both";
    timeline.push({
      x: primary.x,
      note: {
        id: isUnisonBoth && voice === 2 ? `${primary.id}-v2` : primary.id,
        isRest: false,
        pitch: mainPitch,
        chordPitches: extraPitches.length > 0 ? extraPitches : void 0,
        type: noteType,
        dots: primary.dots,
        durationBeats,
        voice,
        staff: staffNum,
        stemDirection: effectiveStem,
        tie: groupTie,
        slur: groupSlur
      }
    });
    i++;
  }
  for (const rest of voiceRests) {
    const isUnisonBoth = getRestVoice(rest) === "both";
    timeline.push({
      x: rest.x,
      note: {
        id: isUnisonBoth && voice === 2 ? `${rest.id}-v2` : rest.id,
        isRest: true,
        type: rest.restType,
        dots: rest.dots,
        durationBeats: rest.durationBeats || noteTypeToBeats(rest.restType, rest.dots),
        voice,
        staff: staffNum
      }
    });
  }
  timeline.sort((a, b) => a.x - b.x);
  const totalBeats = Number(
    timeline.reduce((acc, item) => acc + item.note.durationBeats, 0).toFixed(3)
  );
  return { timeline, totalBeats };
}
function buildValidSegmentsForSystem(sys, barlines, noteheads, rests) {
  const avgGap = Math.max(
    6,
    (sys.leftBottomY - sys.leftTopY + (sys.rightBottomY - sys.rightTopY)) / 8
  );
  const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sysNotes = noteheads.filter((n) => n.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sysRests = rests.filter((r) => r.systemId === sys.id).sort((a, b) => a.x - b.x);
  const rawSegments = [];
  let cursorX = sys.leftX;
  let pendingStartBar;
  for (const bar of sysBars) {
    if (bar.x - cursorX < avgGap * 2.2) {
      pendingStartBar = bar.kind;
      cursorX = bar.x;
      continue;
    }
    rawSegments.push({
      startX: cursorX,
      endX: bar.x,
      startBar: pendingStartBar,
      endBar: bar.kind
    });
    pendingStartBar = bar.kind === "repeat-start" ? "repeat-start" : void 0;
    cursorX = bar.x;
  }
  const hasTrailingEvents = sysNotes.some((n) => n.x > cursorX + avgGap * 0.8) || sysRests.some((r) => r.x > cursorX + avgGap * 0.8);
  if (hasTrailingEvents || rawSegments.length === 0) {
    rawSegments.push({
      startX: cursorX,
      endX: sys.rightX,
      startBar: pendingStartBar,
      endBar: "single"
    });
  }
  const validSegments = [];
  let carryStartBar;
  for (let segIdx = 0; segIdx < rawSegments.length; segIdx++) {
    const seg = rawSegments[segIdx];
    const segNotes = sysNotes.filter((n) => n.x >= seg.startX && n.x <= seg.endX);
    const segRests = sysRests.filter((r) => r.x >= seg.startX && r.x <= seg.endX);
    if (segIdx === 0 && segNotes.length === 0 && segRests.length === 0 && (seg.endBar === "repeat-start" || seg.endX - seg.startX <= avgGap * 11)) {
      carryStartBar = seg.endBar;
      continue;
    }
    validSegments.push({
      startX: seg.startX,
      endX: seg.endX,
      startBar: carryStartBar ?? seg.startBar,
      endBar: seg.endBar,
      notes: segNotes,
      rests: segRests
    });
    carryStartBar = void 0;
  }
  return { avgGap, segments: validSegments };
}
function groupOrderedAccolades(systems) {
  const byAcc = /* @__PURE__ */ new Map();
  systems.forEach((sys, idx) => {
    const aIdx = sys.accoladeIndex ?? idx + 1;
    const list = byAcc.get(aIdx) ?? [];
    list.push(sys);
    byAcc.set(aIdx, list);
  });
  return Array.from(byAcc.entries()).map(([accoladeIndex, list]) => ({
    accoladeIndex,
    systems: [...list].sort((a, b) => {
      const yDiff = a.leftTopY - b.leftTopY;
      if (Math.abs(yDiff) > 4) return yDiff;
      return (a.trackIndex ?? 1) - (b.trackIndex ?? 1);
    })
  })).sort((a, b) => {
    const topA = Math.min(...a.systems.map((s) => s.leftTopY));
    const topB = Math.min(...b.systems.map((s) => s.leftTopY));
    return topA - topB;
  });
}
function resolveEffectiveTimeSignaturesBySystem(systems, timeSignature, timeSignatures) {
  const result = /* @__PURE__ */ new Map();
  const buckets = groupOrderedAccolades(systems);
  const bySysId = /* @__PURE__ */ new Map();
  for (const ts of timeSignatures ?? []) {
    if (ts.systemId) bySysId.set(ts.systemId, ts);
  }
  let activeBeats = Math.max(1, timeSignature?.beats || 4);
  let activeBeatType = Math.max(1, timeSignature?.beatType || 4);
  let activeSource = timeSignature;
  for (const bucket of buckets) {
    for (const sys of bucket.systems) {
      const explicit = bySysId.get(sys.id);
      if (explicit && !explicit.cleared && explicit.detectedBy !== "inherited") {
        activeBeats = Math.max(1, explicit.beats || 4);
        activeBeatType = Math.max(1, explicit.beatType || 4);
        activeSource = explicit;
      }
      result.set(sys.id, {
        beats: activeBeats,
        beatType: activeBeatType,
        expectedBeats: Number((activeBeats * (4 / activeBeatType)).toFixed(3)),
        source: explicit ?? activeSource
      });
    }
  }
  return result;
}
function analyzeGuidedMeasures(params) {
  const {
    systems,
    barlines,
    noteheads,
    rests,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures
  } = params;
  const meterMap = resolveEffectiveTimeSignaturesBySystem(systems, timeSignature, timeSignatures);
  const firstOrdered = groupOrderedAccolades(systems)[0]?.systems[0];
  const primaryMeter = firstOrdered ? meterMap.get(firstOrdered.id) : void 0;
  const expectedBeats = primaryMeter?.expectedBeats ?? Number(((timeSignature.beats || 4) * (4 / (timeSignature.beatType || 4))).toFixed(3));
  const primaryClef = clefs[0]?.clef ?? "treble";
  const buckets = groupOrderedAccolades(systems);
  const hasMultiTrack = buckets.some((b) => b.systems.length >= 2);
  const hasAnyVoice2 = noteheads.some((n) => {
    const v = getNoteheadVoice(n);
    return v === 2 || v === "both";
  }) || rests.some((r) => {
    const v = getRestVoice(r);
    return v === 2 || v === "both";
  });
  const out = [];
  let measureNum = 1;
  let measureCount = 0;
  let okMeasureCount = 0;
  buckets.forEach((bucket, bucketIdx) => {
    const perStaff = bucket.systems.map((sys, slotIdx) => {
      const sysClef = clefs.find((c) => c.systemId === sys.id)?.clef ?? primaryClef;
      const sysFifths = getSystemKeyFifths(sys.id, keyBoxes, keyFifths);
      const sysMeter = meterMap.get(sys.id);
      const sysExpectedBeats = sysMeter?.expectedBeats ?? expectedBeats;
      const sysTimeBeats = sysMeter?.beats ?? timeSignature.beats;
      const sysTimeBeatType = sysMeter?.beatType ?? timeSignature.beatType;
      const { avgGap, segments } = buildValidSegmentsForSystem(sys, barlines, noteheads, rests);
      return {
        sys,
        slotIdx,
        sysClef,
        sysFifths,
        sysExpectedBeats,
        sysTimeBeats,
        sysTimeBeatType,
        avgGap,
        segments
      };
    });
    const maxCols = Math.max(...perStaff.map((p) => p.segments.length), 0);
    for (let colIdx = 0; colIdx < maxCols; colIdx++) {
      const colCells = perStaff.map((ps) => {
        const seg = ps.segments[colIdx];
        if (!seg) {
          return {
            ps,
            seg: null,
            v1Total: 0,
            v2Total: 0,
            v1Count: 0,
            segHasVoice2: false
          };
        }
        const v1 = buildVoiceTimeline(seg.notes, seg.rests, 1, ps.sysClef, ps.sysFifths, ps.avgGap);
        const v2 = buildVoiceTimeline(seg.notes, seg.rests, 2, ps.sysClef, ps.sysFifths, ps.avgGap);
        const segHasVoice2 = v2.timeline.length > 0 || seg.notes.some((n) => {
          const v = getNoteheadVoice(n);
          return v === 2 || v === "both";
        }) || seg.rests.some((r) => {
          const v = getRestVoice(r);
          return v === 2 || v === "both";
        });
        return {
          ps,
          seg,
          v1Total: v1.totalBeats,
          v2Total: v2.totalBeats,
          v1Count: v1.timeline.length,
          segHasVoice2
        };
      });
      const activeContentCells = colCells.filter(
        (c) => c.seg && (c.seg.notes.length > 0 || c.seg.rests.length > 0)
      );
      const isPickup = bucketIdx === 0 && colIdx === 0 && activeContentCells.length > 0 && activeContentCells.some(
        (c) => c.seg.notes.length > 0 && c.v1Total > 0 && c.v1Total < c.ps.sysExpectedBeats - 0.01
      ) && activeContentCells.every(
        (c) => c.v1Total < c.ps.sysExpectedBeats - 0.01 && (!c.segHasVoice2 || c.v2Total <= 0 || c.v2Total < c.ps.sysExpectedBeats - 0.01)
      );
      const assignedNumber = isPickup ? 0 : measureNum;
      let colAllOk = true;
      for (const cell of colCells) {
        const { ps, seg, v1Total, v2Total, v1Count, segHasVoice2 } = cell;
        if (!seg) {
          const fallbackStart = Math.max(ps.sys.leftX, ps.sys.rightX - ps.avgGap * 4);
          const midX2 = (fallbackStart + ps.sys.rightX) / 2;
          const geom2 = getSystemGeometryAtX(ps.sys, midX2);
          colAllOk = false;
          out.push({
            measureNumber: assignedNumber,
            systemId: ps.sys.id,
            accoladeIndex: bucket.accoladeIndex,
            trackIndex: ps.sys.trackIndex ?? ps.slotIdx + 1,
            partName: ps.sys.partName,
            colIndex: colIdx,
            missingSegment: true,
            startX: fallbackStart,
            endX: ps.sys.rightX,
            midX: midX2,
            badgeY: geom2.topY - ps.avgGap * 1.4,
            startBar: void 0,
            endBar: "single",
            notes: [],
            rests: [],
            hasVoice2: false,
            voice1Beats: 0,
            voice2Beats: 0,
            expectedBeats: ps.sysExpectedBeats,
            timeBeats: ps.sysTimeBeats,
            timeBeatType: ps.sysTimeBeatType,
            ok: false,
            isPickup
          });
          continue;
        }
        const v1Ok = isPickup || v1Count === 0 && !segHasVoice2 || Math.abs(v1Total - ps.sysExpectedBeats) < 0.01;
        const v2Ok = !segHasVoice2 || isPickup || Math.abs(v2Total - ps.sysExpectedBeats) < 0.01;
        const cellOk = v1Ok && v2Ok;
        if (!cellOk) colAllOk = false;
        const midX = (seg.startX + seg.endX) / 2;
        const geom = getSystemGeometryAtX(ps.sys, midX);
        out.push({
          measureNumber: assignedNumber,
          systemId: ps.sys.id,
          accoladeIndex: bucket.accoladeIndex,
          trackIndex: ps.sys.trackIndex ?? ps.slotIdx + 1,
          partName: ps.sys.partName,
          colIndex: colIdx,
          startX: seg.startX,
          endX: seg.endX,
          midX,
          badgeY: geom.topY - ps.avgGap * 1.4,
          startBar: seg.startBar,
          endBar: seg.endBar,
          notes: seg.notes,
          rests: seg.rests,
          hasVoice2: segHasVoice2,
          voice1Beats: v1Total,
          voice2Beats: v2Total,
          expectedBeats: ps.sysExpectedBeats,
          timeBeats: ps.sysTimeBeats,
          timeBeatType: ps.sysTimeBeatType,
          ok: cellOk,
          isPickup
        });
      }
      measureCount += 1;
      if (colAllOk) okMeasureCount += 1;
      if (!isPickup) measureNum++;
    }
  });
  return {
    expectedBeats,
    hasAnyVoice2,
    hasMultiTrack,
    measureCount,
    okMeasureCount,
    measures: out
  };
}
function buildOmrMeasureFromCells(params) {
  const {
    cells,
    systems,
    clefs,
    primaryClef,
    keyFifths,
    keyBoxes,
    arcs,
    expectedBeats,
    timeSignature,
    fallbackMeasureNumber,
    isMultiStaffPart,
    harmonies = [],
    effectiveChordNotation = "en",
    lyrics = []
  } = params;
  const allNotes = [];
  const allHarmonies = [];
  const confidences = [];
  const hints = [];
  cells.forEach((m, staffIdx) => {
    const staffNum = isMultiStaffPart ? staffIdx + 1 : void 0;
    const sys = systems.find((s) => s.id === m.systemId);
    const sysClef = clefs.find((c) => c.systemId === m.systemId)?.clef ?? primaryClef;
    const sysFifths = getSystemKeyFifths(m.systemId, keyBoxes, keyFifths);
    const avgGap = sys ? Math.max(6, (sys.leftBottomY - sys.leftTopY + (sys.rightBottomY - sys.rightTopY)) / 8) : 12;
    const v1 = buildVoiceTimeline(m.notes, m.rests, 1, sysClef, sysFifths, avgGap, arcs, staffNum);
    const v1Notes = v1.timeline.map((t) => t.note);
    let extraVoiceNotes = [];
    for (const vNum of [2, 3, 4]) {
      if (vNum === 2 && !m.hasVoice2 && !m.notes.some((n) => getNoteheadVoices(n).includes(2)) && !m.rests.some((r) => getRestVoices(r).includes(2))) {
        continue;
      }
      if (vNum >= 3 && !m.notes.some((n) => getNoteheadVoices(n).includes(vNum)) && !m.rests.some((r) => getRestVoices(r).includes(vNum))) {
        continue;
      }
      const vt = buildVoiceTimeline(
        m.notes,
        m.rests,
        vNum,
        sysClef,
        sysFifths,
        avgGap,
        arcs,
        staffNum
      );
      extraVoiceNotes = extraVoiceNotes.concat(vt.timeline.map((t) => t.note));
    }
    const mExpectedBeats = m.expectedBeats ?? expectedBeats;
    const mTimeBeats = m.timeBeats ?? timeSignature.beats;
    const mTimeBeatType = m.timeBeatType ?? timeSignature.beatType;
    if (v1Notes.length === 0 && extraVoiceNotes.length === 0) {
      v1Notes.push({
        id: `guided-m${m.measureNumber}-${m.systemId}-rest`,
        isRest: true,
        type: "whole",
        durationBeats: mExpectedBeats,
        voice: 1,
        staff: staffNum
      });
    }
    allNotes.push(...v1Notes, ...extraVoiceNotes);
    if (staffIdx === 0 && harmonies.length > 0) {
      const cellHarmonies = harmonies.filter((h) => {
        if (h.systemId !== m.systemId) return false;
        const cx = h.x + h.width / 2;
        return cx >= m.startX - 4 && cx < m.endX + 4;
      }).sort((a, b) => a.x - b.x);
      if (cellHarmonies.length > 0) {
        let cursorBeats = 0;
        const v1Timed = v1.timeline.map((t) => {
          const entry = { x: t.x, beat: cursorBeats };
          cursorBeats += t.note.durationBeats;
          return entry;
        });
        const span = Math.max(1, m.endX - m.startX);
        for (const h of cellHarmonies) {
          const cx = h.x + h.width / 2;
          let beatOffset = 0;
          if (v1Timed.length > 0) {
            let bestDist = Infinity;
            for (const ev of v1Timed) {
              const d = Math.abs(ev.x - cx);
              if (d < bestDist) {
                bestDist = d;
                beatOffset = ev.beat;
              }
            }
          } else {
            const rel = Math.max(0, Math.min(0.99, (cx - m.startX) / span));
            beatOffset = Math.round(rel * mExpectedBeats * 4) / 4;
          }
          allHarmonies.push({
            id: h.id,
            beatOffset,
            rootStep: h.rootStep,
            rootAlter: h.rootAlter,
            kind: h.kind,
            kindText: h.kindText,
            bassStep: h.bassStep,
            bassAlter: h.bassAlter,
            rawText: h.rawText,
            displayText: formatChordSymbol(h, effectiveChordNotation, "unicode"),
            parenthesized: h.parenthesized || void 0,
            notationHint: effectiveChordNotation
          });
        }
      }
    }
    if (staffIdx === 0 && lyrics.length > 0) {
      const vocalEvents = v1.timeline.filter((t) => !t.note.isRest);
      if (vocalEvents.length > 0) {
        const sysLyricsAll = lyrics.filter((ly) => ly.systemId === m.systemId);
        const rowKeyFor = (ly) => ly.rowId ?? `v-${ly.verse}`;
        const rowMeta = /* @__PURE__ */ new Map();
        for (const ly of sysLyricsAll) {
          const rk = rowKeyFor(ly);
          const cur = rowMeta.get(rk);
          const prefV = Math.max(1, ly.verses?.[0] ?? ly.verse ?? 1);
          if (!cur) {
            rowMeta.set(rk, { minY: ly.y, minX: ly.x, firstId: ly.id, preferredVerse: prefV });
          } else {
            if (ly.y < cur.minY) cur.minY = ly.y;
            if (ly.x < cur.minX) {
              cur.minX = ly.x;
              cur.firstId = ly.id;
            }
          }
        }
        const sortedRowEntries = Array.from(rowMeta.entries()).sort(
          (a, b) => a[1].minY - b[1].minY || a[1].preferredVerse - b[1].preferredVerse
        );
        const rowNumberMap = /* @__PURE__ */ new Map();
        const usedNumbers = /* @__PURE__ */ new Set();
        for (const [rk, meta] of sortedRowEntries) {
          let candidate = meta.preferredVerse;
          while (usedNumbers.has(candidate)) {
            candidate += 1;
          }
          usedNumbers.add(candidate);
          rowNumberMap.set(rk, candidate);
        }
        const vocalIds = new Set(vocalEvents.map((t) => t.note.id));
        const allCellNoteIds = new Set(m.notes.map((n) => n.id));
        const cellLyrics = sysLyricsAll.filter((ly) => {
          if (ly.anchorNoteId && vocalIds.has(ly.anchorNoteId)) return true;
          if (ly.anchorNoteId && allCellNoteIds.has(ly.anchorNoteId)) return true;
          const cx = ly.x + ly.width / 2;
          return cx >= m.startX - 4 && cx < m.endX + 4;
        }).sort((a, b) => {
          const na = rowNumberMap.get(rowKeyFor(a)) ?? a.verse;
          const nb = rowNumberMap.get(rowKeyFor(b)) ?? b.verse;
          return na !== nb ? na - nb : a.x - b.x;
        });
        for (const ly of cellLyrics) {
          let targetEvent = (ly.anchorNoteId ? vocalEvents.find((ev) => ev.note.id === ly.anchorNoteId) : void 0) ?? null;
          if (!targetEvent) {
            const cx = ly.x + ly.width / 2;
            let bestDist = Infinity;
            for (const ev of vocalEvents) {
              const d = Math.abs(ev.x - cx);
              if (d < bestDist) {
                bestDist = d;
                targetEvent = ev;
              }
            }
          }
          if (targetEvent) {
            const rk = rowKeyFor(ly);
            const assignedNum = rowNumberMap.get(rk) ?? Math.max(1, ly.verse);
            const hasMultiOrRepeat = ly.verses && ly.verses.length > 1 || ly.repeats && ly.repeats.length > 0;
            const isFirstInRow = rowMeta.get(rk)?.firstId === ly.id;
            const labelPrefix = hasMultiOrRepeat && isFirstInRow ? `${formatLyricRowLabel(ly.verses ?? [ly.verse], ly.repeats ?? [], ly.rowLabel)} ` : "";
            const exportText = labelPrefix && !ly.text.startsWith(labelPrefix.trim()) ? `${labelPrefix}${ly.text}` : ly.text;
            const entry = {
              verse: assignedNum,
              syllabic: ly.syllabic,
              text: exportText,
              ...ly.extend ? { extend: true } : {}
            };
            const list = targetEvent.note.lyrics ?? [];
            const existingIdx = list.findIndex((item) => item.verse === assignedNum);
            if (existingIdx >= 0) {
              list[existingIdx] = entry;
            } else {
              list.push(entry);
            }
            list.sort((a, b) => a.verse - b.verse);
            targetEvent.note.lyrics = list;
          }
        }
      }
    }
    const v1Diff = Math.abs(m.voice1Beats - mExpectedBeats);
    const v2Diff = m.hasVoice2 ? Math.abs(m.voice2Beats - mExpectedBeats) : 0;
    const maxDiff = Math.max(v1Diff, v2Diff);
    const conf = m.missingSegment ? 68 : m.isPickup ? 97 : maxDiff < 0.01 ? 99 : maxDiff <= 0.5 ? 88 : maxDiff <= 1 ? 74 : 58;
    confidences.push(conf);
    const prefix = isMultiStaffPart ? `Sys.${staffIdx + 1}: ` : "";
    if (m.missingSegment) {
      hints.push(`${prefix}Fehlender Taktstrich (mit Pause aufgef\xFCllt)`);
    } else if (m.isPickup) {
      hints.push(
        m.hasVoice2 ? `${prefix}Auftakt (St. 1: ${m.voice1Beats}/${mExpectedBeats} \xB7 St. 2: ${m.voice2Beats}/${mExpectedBeats})` : `${prefix}Auftakt (${m.voice1Beats} / ${mExpectedBeats} Schl\xE4ge)`
      );
    } else if (!m.ok) {
      hints.push(
        m.hasVoice2 ? `${prefix}St. 1: ${m.voice1Beats}/${mExpectedBeats} \xB7 St. 2: ${m.voice2Beats}/${mExpectedBeats} Schl\xE4ge` : `${prefix}Erkannte Schlagzahl ${m.voice1Beats} (Takt ${mTimeBeats}/${mTimeBeatType} = ${mExpectedBeats})`
      );
    }
  });
  const primaryCell = cells[0];
  return {
    number: primaryCell?.measureNumber ?? fallbackMeasureNumber,
    notes: allNotes,
    harmonies: allHarmonies.length > 0 ? allHarmonies : void 0,
    confidence: confidences.length > 0 ? Math.min(...confidences) : 80,
    isPickup: primaryCell?.isPickup || void 0,
    implicit: primaryCell?.isPickup || void 0,
    startBarline: primaryCell?.startBar,
    endBarline: primaryCell?.endBar,
    voice1Beats: primaryCell?.voice1Beats,
    voice2Beats: primaryCell?.hasVoice2 ? primaryCell.voice2Beats : void 0,
    timeBeats: primaryCell?.timeBeats,
    timeBeatType: primaryCell?.timeBeatType,
    noteHint: hints.length > 0 ? hints.join(" \xB7 ") : void 0
  };
}
function buildFinalScoreFromGuided(params) {
  const {
    filename,
    systems,
    barlines,
    noteheads,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures
  } = params;
  const rests = params.rests ?? [];
  const arcs = params.arcs ?? [];
  const harmonies = params.harmonies ?? [];
  const lyrics = params.lyrics ?? [];
  const effectiveChordNotation = resolveEffectiveChordNotation(
    params.chordNotationMode,
    harmonies
  );
  const primaryClef = clefs[0]?.clef ?? "treble";
  const analysis = analyzeGuidedMeasures({
    systems,
    barlines,
    noteheads,
    rests,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures
  });
  const expectedBeats = analysis.expectedBeats;
  const buckets = groupOrderedAccolades(systems);
  const orderedSystems = buckets.flatMap((b) => b.systems);
  const cleanTitle = (filename || "Gef\xFChrte Offline-Erkennung").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
  let measures = [];
  let parts;
  if (!analysis.hasMultiTrack) {
    measures = analysis.measures.map(
      (m) => buildOmrMeasureFromCells({
        cells: [m],
        systems,
        clefs,
        primaryClef,
        keyFifths,
        keyBoxes,
        arcs,
        expectedBeats,
        timeSignature,
        fallbackMeasureNumber: m.measureNumber,
        isMultiStaffPart: false,
        harmonies,
        effectiveChordNotation,
        lyrics
      })
    );
    if (measures.length >= 2 && measures[0].isPickup) {
      const last = measures[measures.length - 1];
      const lastV1 = last.voice1Beats ?? last.notes.filter((n) => (n.voice ?? 1) === 1).reduce((a, n) => a + n.durationBeats, 0);
      if (lastV1 > 0 && lastV1 < expectedBeats - 0.01) {
        last.implicit = true;
        last.confidence = Math.max(last.confidence, 95);
        last.noteHint = `Schlusstakt zum Auftakt (${lastV1} / ${expectedBeats} Schl\xE4ge)`;
      }
    }
  } else {
    const extractBucketCandidates = (bucket) => {
      const out = [];
      const consumed = /* @__PURE__ */ new Set();
      for (let sIdx = 0; sIdx < bucket.systems.length; sIdx++) {
        if (consumed.has(sIdx)) continue;
        const sys = bucket.systems[sIdx];
        const isGrand = sys.staffGroupType === "grand-staff" && Boolean(sys.grandStaffGroupId);
        let slotIndices;
        if (isGrand) {
          const siblings = [];
          bucket.systems.forEach((cand, cIdx) => {
            if (!consumed.has(cIdx) && cand.grandStaffGroupId && cand.grandStaffGroupId === sys.grandStaffGroupId) {
              siblings.push(cIdx);
            }
          });
          slotIndices = siblings.length >= 2 ? siblings : [sIdx];
        } else {
          slotIndices = [sIdx];
        }
        slotIndices.forEach((idx) => consumed.add(idx));
        const unitSystems = slotIndices.map((idx) => bucket.systems[idx]);
        const names = unitSystems.map((u) => u.partName?.trim() ?? "").filter(Boolean);
        const abbreviations = unitSystems.map((u) => u.partAbbreviation?.trim() ?? "").filter(Boolean);
        const keySet = /* @__PURE__ */ new Set();
        for (const label of [...names, ...abbreviations]) {
          const key = getCanonicalInstrumentKey(label);
          if (key) keySet.add(key);
        }
        out.push({
          slotIndices,
          systems: unitSystems,
          isGrand: slotIndices.length >= 2,
          staffGroupType: slotIndices.length >= 2 ? "grand-staff" : sys.staffGroupType === "bracket" ? "bracket" : "single",
          names,
          abbreviations,
          canonicalKeys: Array.from(keySet)
        });
      }
      return out;
    };
    const templateBucket = buckets.reduce(
      (best, b) => b.systems.length > best.systems.length ? b : best,
      buckets[0]
    );
    const templateCandidates = extractBucketCandidates(templateBucket);
    const partSpecs = templateCandidates.map((cand, idx) => {
      const initialName = cand.names[0] ?? "";
      const initialAbbr = cand.abbreviations[0] ?? "";
      return {
        id: `P${idx + 1}`,
        name: initialName,
        abbreviation: initialAbbr || void 0,
        staffCount: cand.slotIndices.length,
        isGrand: cand.isGrand,
        slotIndices: cand.slotIndices,
        staffGroupType: cand.staffGroupType,
        staveClefs: cand.systems.map(
          (target) => clefs.find((c) => c.systemId === target.id)?.clef ?? primaryClef
        ),
        staveKeyFifths: cand.systems.map(
          (target) => getSystemKeyFifths(target.id, keyBoxes, keyFifths)
        ),
        canonicalKeys: new Set(cand.canonicalKeys),
        collectedNames: [...cand.names],
        collectedAbbreviations: [...cand.abbreviations]
      };
    });
    const bucketSpecMatch = /* @__PURE__ */ new Map();
    const doesCandidateMatchSpec = (cand, spec) => {
      if (cand.canonicalKeys.length === 0) return false;
      for (const ck of cand.canonicalKeys) {
        if (spec.canonicalKeys.has(ck)) return true;
      }
      for (const cLabel of [...cand.names, ...cand.abbreviations]) {
        for (const sLabel of [spec.name, spec.abbreviation, ...spec.collectedNames, ...spec.collectedAbbreviations]) {
          if (doInstrumentNamesMatch(cLabel, sLabel)) return true;
        }
      }
      return false;
    };
    const registerMatchedCandidate = (spec, cand) => {
      cand.names.forEach((n) => {
        if (!spec.collectedNames.includes(n)) spec.collectedNames.push(n);
      });
      cand.abbreviations.forEach((ab) => {
        if (!spec.collectedAbbreviations.includes(ab)) spec.collectedAbbreviations.push(ab);
      });
      cand.canonicalKeys.forEach((k) => spec.canonicalKeys.add(k));
    };
    for (const bucket of buckets) {
      const candidates = extractBucketCandidates(bucket);
      const matchedMap = /* @__PURE__ */ new Map();
      const usedCandidateIndices = /* @__PURE__ */ new Set();
      const usedSpecIds = /* @__PURE__ */ new Set();
      if (bucket.accoladeIndex === templateBucket.accoladeIndex) {
        candidates.forEach((cand, idx) => {
          const spec = partSpecs[idx];
          if (!spec) return;
          matchedMap.set(spec.id, cand);
          usedCandidateIndices.add(idx);
          usedSpecIds.add(spec.id);
        });
        bucketSpecMatch.set(bucket.accoladeIndex, matchedMap);
        continue;
      }
      candidates.forEach((cand, cIdx) => {
        if (cand.canonicalKeys.length === 0) return;
        let bestSpec = null;
        let bestPenalty = Infinity;
        for (const spec of partSpecs) {
          if (usedSpecIds.has(spec.id)) continue;
          if (!doesCandidateMatchSpec(cand, spec)) continue;
          const grandPenalty = cand.isGrand === spec.isGrand ? 0 : 100;
          const distPenalty = Math.abs(cand.slotIndices[0] - spec.slotIndices[0]);
          const penalty = grandPenalty + distPenalty;
          if (penalty < bestPenalty) {
            bestPenalty = penalty;
            bestSpec = spec;
          }
        }
        if (bestSpec) {
          matchedMap.set(bestSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(bestSpec.id);
          registerMatchedCandidate(bestSpec, cand);
        }
      });
      candidates.forEach((cand, cIdx) => {
        if (usedCandidateIndices.has(cIdx)) return;
        const hasUnusedCompatSpec = partSpecs.some((spec) => !usedSpecIds.has(spec.id));
        const hasExplicitUnmatchedName = cand.canonicalKeys.length > 0 && partSpecs.every(
          (spec) => spec.canonicalKeys.size === 0 || !doesCandidateMatchSpec(cand, spec)
        ) && partSpecs.every((spec) => spec.canonicalKeys.size > 0);
        if (hasExplicitUnmatchedName && !hasUnusedCompatSpec) {
          const newSpec = {
            id: `P${partSpecs.length + 1}`,
            name: cand.names[0] ?? `Instrument ${partSpecs.length + 1}`,
            abbreviation: cand.abbreviations[0] || void 0,
            staffCount: cand.slotIndices.length,
            isGrand: cand.isGrand,
            slotIndices: cand.slotIndices,
            staffGroupType: cand.staffGroupType,
            staveClefs: cand.systems.map(
              (target) => clefs.find((c) => c.systemId === target.id)?.clef ?? primaryClef
            ),
            staveKeyFifths: cand.systems.map(
              (target) => getSystemKeyFifths(target.id, keyBoxes, keyFifths)
            ),
            canonicalKeys: new Set(cand.canonicalKeys),
            collectedNames: [...cand.names],
            collectedAbbreviations: [...cand.abbreviations]
          };
          partSpecs.push(newSpec);
          matchedMap.set(newSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(newSpec.id);
          return;
        }
        let fallbackSpec = null;
        let bestPenalty = Infinity;
        for (const spec of partSpecs) {
          if (usedSpecIds.has(spec.id)) continue;
          const bothNamedConflict = cand.canonicalKeys.length > 0 && spec.canonicalKeys.size > 0 && !doesCandidateMatchSpec(cand, spec);
          if (bothNamedConflict) continue;
          const grandPenalty = cand.isGrand === spec.isGrand ? 0 : 100;
          const distPenalty = Math.abs(cand.slotIndices[0] - spec.slotIndices[0]);
          const penalty = grandPenalty + distPenalty;
          if (penalty < bestPenalty) {
            bestPenalty = penalty;
            fallbackSpec = spec;
          }
        }
        if (fallbackSpec) {
          matchedMap.set(fallbackSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(fallbackSpec.id);
          registerMatchedCandidate(fallbackSpec, cand);
        } else {
          const newSpec = {
            id: `P${partSpecs.length + 1}`,
            name: cand.names[0] ?? `Instrument ${partSpecs.length + 1}`,
            abbreviation: cand.abbreviations[0] || void 0,
            staffCount: cand.slotIndices.length,
            isGrand: cand.isGrand,
            slotIndices: cand.slotIndices,
            staffGroupType: cand.staffGroupType,
            staveClefs: cand.systems.map(
              (target) => clefs.find((c) => c.systemId === target.id)?.clef ?? primaryClef
            ),
            staveKeyFifths: cand.systems.map(
              (target) => getSystemKeyFifths(target.id, keyBoxes, keyFifths)
            ),
            canonicalKeys: new Set(cand.canonicalKeys),
            collectedNames: [...cand.names],
            collectedAbbreviations: [...cand.abbreviations]
          };
          partSpecs.push(newSpec);
          matchedMap.set(newSpec.id, cand);
          usedCandidateIndices.add(cIdx);
          usedSpecIds.add(newSpec.id);
        }
      });
      bucketSpecMatch.set(bucket.accoladeIndex, matchedMap);
    }
    partSpecs.forEach((spec, idx) => {
      let chosenName = "";
      let chosenAbbr = "";
      let chosenTranspose = void 0;
      let chosenMidi = void 0;
      for (const bucket of buckets) {
        const matched = bucketSpecMatch.get(bucket.accoladeIndex)?.get(spec.id);
        if (!matched) continue;
        if (!chosenName && matched.names.length > 0) chosenName = matched.names[0];
        if (!chosenAbbr && matched.abbreviations.length > 0) chosenAbbr = matched.abbreviations[0];
        if (!chosenTranspose) {
          const foundT = matched.systems.find((s) => s.transpose)?.transpose;
          if (foundT) chosenTranspose = foundT;
        }
        if (chosenMidi === void 0) {
          const foundM = matched.systems.find((s) => typeof s.midiProgram === "number")?.midiProgram;
          if (foundM !== void 0) chosenMidi = foundM;
        }
      }
      spec.name = chosenName || spec.collectedNames[0] || (spec.isGrand ? "Klavier" : `Instrument ${idx + 1}`);
      spec.abbreviation = chosenAbbr || spec.collectedAbbreviations[0] || getInstrumentAbbreviation(spec.name) || void 0;
      spec.transpose = chosenTranspose ?? getInstrumentTranspose(spec.name);
      spec.midiProgram = chosenMidi ?? getInstrumentMidiProgram(spec.name);
    });
    const partMeasuresMap = /* @__PURE__ */ new Map();
    partSpecs.forEach((spec) => partMeasuresMap.set(spec.id, []));
    const colsByAccAndCol = /* @__PURE__ */ new Map();
    const orderedColKeys = [];
    for (const cell of analysis.measures) {
      const k = `${cell.accoladeIndex}:${cell.colIndex}`;
      if (!colsByAccAndCol.has(k)) {
        colsByAccAndCol.set(k, {
          accoladeIndex: cell.accoladeIndex,
          colIndex: cell.colIndex,
          cells: []
        });
        orderedColKeys.push(k);
      }
      colsByAccAndCol.get(k).cells.push(cell);
    }
    for (const colKey of orderedColKeys) {
      const colGroup = colsByAccAndCol.get(colKey);
      const matchedInBucket = bucketSpecMatch.get(colGroup.accoladeIndex);
      const cellBySysId = new Map(colGroup.cells.map((c) => [c.systemId, c]));
      const refCell = colGroup.cells[0];
      for (const spec of partSpecs) {
        const matchedCand = matchedInBucket?.get(spec.id);
        const isMultiStaffPart = spec.staffCount >= 2;
        const matchedCells = [];
        for (let localStaffIdx = 0; localStaffIdx < spec.staffCount; localStaffIdx++) {
          const targetSys = matchedCand?.systems[localStaffIdx];
          const found = targetSys ? cellBySysId.get(targetSys.id) : void 0;
          if (found) {
            matchedCells.push(found);
          } else if (refCell) {
            matchedCells.push({
              ...refCell,
              systemId: targetSys?.id ?? `${refCell.systemId}-tacet-${spec.id}-s${localStaffIdx}`,
              trackIndex: spec.slotIndices[localStaffIdx] !== void 0 ? spec.slotIndices[localStaffIdx] + 1 : localStaffIdx + 1,
              notes: [],
              rests: [],
              hasVoice2: false,
              voice1Beats: 0,
              voice2Beats: 0,
              ok: true,
              missingSegment: false
            });
          }
        }
        const built = buildOmrMeasureFromCells({
          cells: matchedCells,
          systems,
          clefs,
          primaryClef: spec.staveClefs[0] ?? primaryClef,
          keyFifths: spec.staveKeyFifths[0] ?? keyFifths,
          keyBoxes,
          arcs,
          expectedBeats,
          timeSignature,
          fallbackMeasureNumber: refCell?.measureNumber ?? 1,
          isMultiStaffPart,
          harmonies,
          effectiveChordNotation,
          lyrics
        });
        partMeasuresMap.get(spec.id).push(built);
      }
    }
    parts = partSpecs.map((spec) => {
      const pMeasures = partMeasuresMap.get(spec.id) ?? [];
      if (pMeasures.length >= 2 && pMeasures[0].isPickup) {
        const last = pMeasures[pMeasures.length - 1];
        const lastV1 = last.voice1Beats ?? last.notes.filter((n) => (n.staff ?? 1) === 1 && (n.voice ?? 1) === 1).reduce((a, n) => a + n.durationBeats, 0);
        if (lastV1 > 0 && lastV1 < expectedBeats - 0.01) {
          last.implicit = true;
          last.confidence = Math.max(last.confidence, 95);
          last.noteHint = `Schlusstakt zum Auftakt (${lastV1} / ${expectedBeats} Schl\xE4ge)`;
        }
      }
      return {
        id: spec.id,
        name: spec.name,
        abbreviation: spec.abbreviation,
        transpose: spec.transpose,
        midiProgram: spec.midiProgram,
        staffCount: spec.staffCount,
        staffGroupType: spec.staffGroupType ?? "single",
        clef: spec.staveClefs[0] ?? primaryClef,
        staveClefs: spec.staveClefs.length >= 2 ? spec.staveClefs : void 0,
        keyFifths: spec.staveKeyFifths[0] ?? keyFifths,
        staveKeyFifths: spec.staveKeyFifths.length >= 2 ? spec.staveKeyFifths : void 0,
        measures: pMeasures
      };
    });
    measures = parts[0]?.measures ?? [];
  }
  const initialTimeBeats = measures[0]?.timeBeats ?? timeSignature.beats;
  const initialTimeBeatType = measures[0]?.timeBeatType ?? timeSignature.beatType;
  const scoreBase = {
    title: cleanTitle || "Gef\xFChrte Offline-Erkennung",
    composer: "Gef\xFChrter Offline-Workflow (16 Schritte)",
    tempoBpm: params.tempoBpm ?? 108,
    keyFifths,
    timeBeats: initialTimeBeats,
    timeBeatType: initialTimeBeatType,
    clef: primaryClef,
    measures,
    parts
  };
  const musicXml = buildMusicXml(scoreBase);
  return {
    ...scoreBase,
    musicXml,
    sourceFilename: filename,
    diagnostics: [
      `Gef\xFChrter Offline-Workflow abgeschlossen (${buckets.length} Akkolade(n), ${orderedSystems.length} Notenzeile(n)${parts ? `, ${parts.length} Instrumente/Stimmen` : ""}, ${barlines.length} Takt-/Wiederholungsstriche${analysis.hasAnyVoice2 ? ", zweistimmig" : ""}).`,
      `${noteheads.length} Notenk\xF6pfe, ${rests.length} Pausen und ${arcs.length} B\xF6gen \xFCber ${measures.length} Takt(e) gepr\xFCft und verifiziert.`,
      `Endg\xFCltige Metadaten: ${primaryClef === "bass" ? "Bassschl\xFCssel" : primaryClef === "alto" ? "Altschl\xFCssel" : "Violinschl\xFCssel"} \xB7 ${keyFifths} Vorzeichen \xB7 ${timeSignature.beats}/${timeSignature.beatType}-Takt${measures[0]?.isPickup ? " (mit Auftakt)" : ""}.`
    ]
  };
}
function isSystemPolyphonicNotes(sys, sysNotes) {
  if (sysNotes.some(
    (n) => n.stemDirection === "both" || n.voice === 2 || n.voice === "both" || n.voices && n.voices.some((v) => v !== 1)
  )) {
    return true;
  }
  const avgGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  for (let i = 0; i < sysNotes.length; i++) {
    const a = sysNotes[i];
    if (a.stemDirection !== "up" && a.stemDirection !== "down") continue;
    for (let j = i + 1; j < sysNotes.length; j++) {
      const b = sysNotes[j];
      if (Math.abs(a.x - b.x) <= avgGap * 1.65) {
        if (a.stemDirection === "up" && b.stemDirection === "down" || a.stemDirection === "down" && b.stemDirection === "up") {
          return true;
        }
      }
    }
  }
  return false;
}
function buildBeamForNoteGroup(sys, rawGroup, stemSide, beamLevel, beamId) {
  const group = rawGroup.filter((n) => n.systemId === sys.id && n.fill === "filled").sort((a, b) => a.x - b.x);
  if (group.length < 2) return null;
  const first = group[0];
  const last = group[group.length - 1];
  const g = getSystemGeometryAtX(sys, first.x).lineGap;
  if (last.x - first.x < g * 0.45) return null;
  const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
  const startX = Math.round(getNoteheadStemX(first, stemSide, g));
  const endX = Math.round(getNoteheadStemX(last, stemSide, lastG));
  const baseOffset = Math.round(g * (beamLevel >= 3 ? 3.5 + (beamLevel - 3) * 0.45 : beamLevel === 2 ? 3.2 : 3));
  let startY = stemSide === "up" ? Math.round(first.y - baseOffset) : Math.round(first.y + baseOffset);
  let endY = stemSide === "up" ? Math.round(last.y - baseOffset) : Math.round(last.y + baseOffset);
  const maxSlope = Math.round(g * 1.4);
  if (endY - startY > maxSlope) endY = startY + maxSlope;
  if (startY - endY > maxSlope) endY = startY - maxSlope;
  const spanX = Math.max(1, endX - startX);
  for (const nh of group) {
    const nhG = getSystemGeometryAtX(sys, nh.x).lineGap;
    const sx = getNoteheadStemX(nh, stemSide, nhG);
    const lineY = startY + (endY - startY) * (sx - startX) / spanX;
    if (stemSide === "up") {
      const minTip = nh.y - nhG * 1.9;
      if (lineY > minTip) {
        const shift = Math.ceil(lineY - minTip);
        startY -= shift;
        endY -= shift;
      }
    } else {
      const minTip = nh.y + nhG * 1.9;
      if (lineY < minTip) {
        const shift = Math.ceil(minTip - lineY);
        startY += shift;
        endY += shift;
      }
    }
  }
  return {
    id: beamId ?? `beam-${sys.id}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`,
    systemId: sys.id,
    noteIds: group.map((n) => n.id),
    stemSide,
    beamLevel,
    startX,
    startY,
    endX,
    endY
  };
}
function autoBeamFlaggedNotesByRules(params) {
  const {
    systems,
    barlines,
    noteheads,
    beams,
    rests = [],
    timeSignature,
    timeSignatures,
    clefs = [],
    keyFifths = 0,
    keyBoxes,
    onlyForNoteIds
  } = params;
  const fallbackTs = timeSignature ?? {
    beats: 4,
    beatType: 4,
    x: 0,
    yTop: 0,
    yBottom: 0,
    detectedBy: "rhythm-fallback"
  };
  const meterMap = resolveEffectiveTimeSignaturesBySystem(systems, fallbackTs, timeSignatures);
  let workingBeams = [...beams];
  let seq = 1;
  for (const sys of systems) {
    const sysMeter = meterMap.get(sys.id);
    const tsBeats = sysMeter?.beats ?? fallbackTs.beats;
    const tsBeatType = sysMeter?.beatType ?? fallbackTs.beatType;
    const groupBeats = !fallbackTs.cleared || sysMeter && !sysMeter.source.cleared ? tsBeatType === 8 && tsBeats >= 6 && tsBeats % 3 === 0 ? 1.5 : tsBeatType === 2 ? 2 : 1 : 1;
    const avgGap = Math.max(
      6,
      (sys.leftBottomY - sys.leftTopY + (sys.rightBottomY - sys.rightTopY)) / 8
    );
    const sysNotes = noteheads.filter((n) => n.systemId === sys.id).sort((a, b) => a.x - b.x);
    const sysRests = rests.filter((r) => r.systemId === sys.id).sort((a, b) => a.x - b.x);
    const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
    if (sysNotes.length < 2) continue;
    const isPolySys = isSystemPolyphonicNotes(sys, sysNotes);
    const segments = [];
    let cursorX = sys.leftX;
    for (const bar of sysBars) {
      if (bar.x - cursorX < avgGap * 2.2) {
        cursorX = bar.x;
        continue;
      }
      segments.push({ startX: cursorX, endX: bar.x });
      cursorX = bar.x;
    }
    segments.push({ startX: cursorX, endX: sys.rightX });
    const tracks = isPolySys ? [1, 2] : ["single"];
    for (const seg of segments) {
      const segNotes = sysNotes.filter((n) => n.x >= seg.startX && n.x <= seg.endX);
      const segRests = sysRests.filter((r) => r.x >= seg.startX && r.x <= seg.endX);
      if (segNotes.length < 2) continue;
      for (const track of tracks) {
        const trackNotes = track === "single" ? segNotes : segNotes.filter((n) => {
          const v = getNoteheadVoice(n);
          return v === track || v === "both";
        });
        const trackRests = track === "single" ? segRests : segRests.filter((r) => {
          const v = getRestVoice(r);
          return v === track || v === "both";
        });
        if (trackNotes.length < 2) continue;
        const slots = [];
        let idx = 0;
        while (idx < trackNotes.length) {
          const first = trackNotes[idx];
          const chord = [first];
          while (idx + 1 < trackNotes.length && belongsToChordGroup(trackNotes[idx + 1], chord, track, avgGap)) {
            idx++;
            chord.push(trackNotes[idx]);
          }
          const primary = chord[0];
          const effDir = track === "single" ? primary.stemDirection : primary.stemDirection === "both" ? track === 1 ? "up" : "down" : primary.stemDirection;
          const effBeam = primary.fill === "filled" && effDir !== "none" ? track === 2 && primary.stemDirection === "both" ? primary.downBeamLevel ?? primary.beamLevel : primary.beamLevel : 0;
          const noteType = deriveNoteType(primary.fill, effDir, effBeam);
          const durationBeats = noteTypeToBeats(noteType, primary.dots);
          const existingBeam = effBeam >= 1 ? workingBeams.find((bm) => {
            if (bm.systemId !== sys.id) return false;
            if (track === 1 && bm.stemSide !== "up") return false;
            if (track === 2 && bm.stemSide !== "down") return false;
            return chord.some((cn) => bm.noteIds.includes(cn.id));
          }) : void 0;
          slots.push({
            kind: "notes",
            x: primary.x,
            notes: chord,
            durationBeats,
            beamLevel: effBeam,
            existingBeam
          });
          idx++;
        }
        for (const r of trackRests) {
          slots.push({
            kind: "rest",
            x: r.x,
            durationBeats: r.durationBeats || noteTypeToBeats(r.restType, r.dots)
          });
        }
        slots.sort((a, b) => a.x - b.x);
        let beatPos = 0;
        let run = [];
        let runLevel = null;
        let runBeatGroup = -1;
        const flushRun = () => {
          if (run.length >= 2 && runLevel !== null) {
            const allNotes = run.flatMap((e) => e.notes);
            const allIds = new Set(allNotes.map((n) => n.id));
            const touchesScope = !onlyForNoteIds || allNotes.some((n) => onlyForNoteIds.has(n.id));
            const existingIds = /* @__PURE__ */ new Set();
            for (const entry of run) {
              if (entry.existingBeam) existingIds.add(entry.existingBeam.id);
            }
            const canMergeExisting = Array.from(existingIds).every((bmId) => {
              const bm = workingBeams.find((item) => item.id === bmId);
              return bm ? bm.noteIds.every((id) => allIds.has(id)) : true;
            });
            if (touchesScope && canMergeExisting) {
              const targetSide = track === 1 ? "up" : track === 2 ? "down" : (() => {
                const existingSide = run.find((e) => e.existingBeam)?.existingBeam?.stemSide;
                if (existingSide) return existingSide;
                const downVotes = allNotes.filter((n) => n.stemDirection === "down").length;
                const upVotes = allNotes.filter((n) => n.stemDirection === "up").length;
                if (downVotes > upVotes) return "down";
                if (upVotes > downVotes) return "up";
                const avgPos = allNotes.reduce((s, n) => s + n.staffPos, 0) / allNotes.length;
                return avgPos >= 4 ? "down" : "up";
              })();
              const needsNewBeam = existingIds.size !== 1 || run.some((e) => !e.existingBeam);
              if (needsNewBeam) {
                workingBeams = workingBeams.filter((bm) => !existingIds.has(bm.id));
                workingBeams = detachNoteheadsFromBeams(
                  workingBeams,
                  allIds,
                  systems,
                  noteheads,
                  [targetSide]
                );
                const created = buildBeamForNoteGroup(
                  sys,
                  allNotes,
                  targetSide,
                  runLevel,
                  `beam-rule-${sys.id}-${Date.now()}-${seq++}`
                );
                if (created) {
                  workingBeams.push(created);
                }
              }
            }
          }
          run = [];
          runLevel = null;
          runBeatGroup = -1;
        };
        for (const slot of slots) {
          const beatGroup = Math.floor((beatPos + 1e-4) / groupBeats);
          if (slot.kind === "rest" || slot.beamLevel === 0) {
            flushRun();
            beatPos += slot.durationBeats;
            continue;
          }
          const g = getSystemGeometryAtX(sys, slot.x).lineGap;
          const prevEntry = run[run.length - 1];
          const hugeVisualGap = prevEntry ? slot.x - prevEntry.x > g * 6.5 : false;
          const matchesRun = run.length > 0 && runLevel === slot.beamLevel && runBeatGroup === beatGroup && !hugeVisualGap;
          if (!matchesRun) {
            flushRun();
            runLevel = slot.beamLevel;
            runBeatGroup = beatGroup;
          }
          run.push({
            notes: slot.notes,
            x: slot.x,
            existingBeam: slot.existingBeam
          });
          beatPos += slot.durationBeats;
        }
        flushRun();
      }
    }
  }
  return reconcileBeamsAndNoteheads(noteheads, workingBeams, systems, clefs, keyFifths, keyBoxes);
}

// src/omr/guidedClassicalOmr.ts
var SESSION_CACHE = /* @__PURE__ */ new Map();
var MAX_CACHED_SESSIONS = 8;
function saveSession(entry) {
  if (SESSION_CACHE.size >= MAX_CACHED_SESSIONS) {
    const oldestKey = SESSION_CACHE.keys().next().value;
    if (oldestKey) SESSION_CACHE.delete(oldestKey);
  }
  SESSION_CACHE.set(entry.sessionId, entry);
}
var MAX_IMAGE_BUFFER_BYTES2 = 25 * 1024 * 1024;
var MAX_IMAGE_DIMENSION2 = 12e3;
var MAX_IMAGE_PIXELS2 = 4e7;
function assertSafePngDimensions2(buffer) {
  if (buffer.length < 24 || buffer.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("Ung\xFCltige PNG-Datei (IHDR-Header fehlt).");
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width === 0 || height === 0 || width > MAX_IMAGE_DIMENSION2 || height > MAX_IMAGE_DIMENSION2 || width * height > MAX_IMAGE_PIXELS2) {
    throw new Error("PNG-Bildaufl\xF6sung \xFCberschreitet das Sicherheitslimit (max. 40 MP / 12000 px).");
  }
}
function decodeImageBuffer2(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0 || buffer.length > MAX_IMAGE_BUFFER_BYTES2) {
    throw new Error("Bilddatei ist leer oder \xFCberschreitet das Limit von 25 MB.");
  }
  const isPng = mimeType === "image/png" || buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71;
  if (isPng) {
    assertSafePngDimensions2(buffer);
    const decoded = import_pngjs2.PNG.sync.read(buffer);
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: new Uint8Array(decoded.data)
    };
  }
  const isJpeg = mimeType === "image/jpeg" || mimeType === "image/jpg" || buffer[0] === 255 && buffer[1] === 216;
  if (isJpeg) {
    const jpegOpts = {
      useTArray: true,
      formatAsRGBA: true,
      maxResolutionInMP: 40,
      maxMemoryUsageInMB: 256
    };
    const decoded = import_jpeg_js2.default.decode(buffer, jpegOpts);
    if (decoded.width <= 0 || decoded.height <= 0 || decoded.width > MAX_IMAGE_DIMENSION2 || decoded.height > MAX_IMAGE_DIMENSION2 || decoded.width * decoded.height > MAX_IMAGE_PIXELS2) {
      throw new Error("JPEG-Bildaufl\xF6sung \xFCberschreitet das Sicherheitslimit (max. 40 MP / 12000 px).");
    }
    return {
      width: decoded.width,
      height: decoded.height,
      rgba: decoded.data
    };
  }
  throw new Error(
    `Format ${mimeType} wird im Offline-Modus nur nach PNG/JPEG-Rasterung unterst\xFCtzt.`
  );
}
function normalizeResolution2(img) {
  const maxWidth = 1600;
  if (img.width <= maxWidth) return img;
  const scale = maxWidth / img.width;
  const nw = maxWidth;
  const nh = Math.max(1, Math.round(img.height * scale));
  const out = new Uint8Array(nw * nh * 4);
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(img.height - 1, Math.floor(y / scale));
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(img.width - 1, Math.floor(x / scale));
      const si = (sy * img.width + sx) * 4;
      const di = (y * nw + x) * 4;
      out[di] = img.rgba[si];
      out[di + 1] = img.rgba[si + 1];
      out[di + 2] = img.rgba[si + 2];
      out[di + 3] = img.rgba[si + 3];
    }
  }
  return { width: nw, height: nh, rgba: out };
}
function toGrayscaleAndAdaptiveBin2(img) {
  const { width, height, rgba } = img;
  const total = width * height;
  const gray = new Uint8Array(total);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3] / 255;
    const r = rgba[idx] * a + 255 * (1 - a);
    const g = rgba[idx + 1] * a + 255 * (1 - a);
    const b = rgba[idx + 2] * a + 255 * (1 - a);
    const lum = Math.min(255, Math.max(0, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    gray[i] = lum;
    hist[lum]++;
  }
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumBg = 0;
  let weightBg = 0;
  let maxVar = -1;
  let otsu = 160;
  for (let t = 0; t < 256; t++) {
    weightBg += hist[t];
    if (weightBg === 0) continue;
    const weightFg = total - weightBg;
    if (weightFg === 0) break;
    sumBg += t * hist[t];
    const meanBg = sumBg / weightBg;
    const meanFg = (sumAll - sumBg) / weightFg;
    const betweenVar = weightBg * weightFg * (meanBg - meanFg) * (meanBg - meanFg);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      otsu = t;
    }
  }
  const otsuThreshold = Math.max(90, Math.min(215, otsu));
  const w1 = width + 1;
  const integ = new Float64Array(w1 * (height + 1));
  const integSq = new Float64Array(w1 * (height + 1));
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    let rowSq = 0;
    const gOff = (y - 1) * width;
    const iOff = y * w1;
    const pOff = (y - 1) * w1;
    for (let x = 1; x <= width; x++) {
      const v = gray[gOff + x - 1];
      rowSum += v;
      rowSq += v * v;
      integ[iOff + x] = integ[pOff + x] + rowSum;
      integSq[iOff + x] = integSq[pOff + x] + rowSq;
    }
  }
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const boxMean = (x0, y0, x1, y1) => {
    const area = Math.max(1, (x1 - x0) * (y1 - y0));
    const s = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
    return s / area;
  };
  const qMeans = [
    boxMean(0, 0, halfW, halfH),
    boxMean(halfW, 0, width, halfH),
    boxMean(0, halfH, halfW, height),
    boxMean(halfW, halfH, width, height)
  ];
  const lightingSpread = Math.max(...qMeans) - Math.min(...qMeans);
  const usedAdaptive = lightingSpread > 14;
  const bin = new Uint8Array(total);
  if (!usedAdaptive) {
    for (let i = 0; i < total; i++) {
      bin[i] = gray[i] < otsuThreshold ? 1 : 0;
    }
    return { bin, otsuThreshold, usedAdaptive };
  }
  const rad = Math.max(18, Math.round(Math.min(width, height) * 0.025));
  const k = 0.22;
  const R = 128;
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - rad);
    const y1 = Math.min(height, y + rad + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - rad);
      const x1 = Math.min(width, x + rad + 1);
      const area = (x1 - x0) * (y1 - y0);
      const sum = integ[y1 * w1 + x1] - integ[y0 * w1 + x1] - integ[y1 * w1 + x0] + integ[y0 * w1 + x0];
      const sumSq = integSq[y1 * w1 + x1] - integSq[y0 * w1 + x1] - integSq[y1 * w1 + x0] + integSq[y0 * w1 + x0];
      const mean = sum / area;
      const variance = Math.max(0, sumSq / area - mean * mean);
      const std = Math.sqrt(variance);
      if (std < 6 && gray[y * width + x] > otsuThreshold - 20) {
        bin[y * width + x] = 0;
      } else {
        const localThresh = mean * (1 + k * (std / R - 1));
        bin[y * width + x] = gray[y * width + x] < localThresh ? 1 : 0;
      }
    }
  }
  return { bin, otsuThreshold, usedAdaptive };
}
function estimateAndCorrectSkewWithRgba(bin, rgba, width, height) {
  const step = width > 900 ? 2 : 1;
  const cx = width / 2;
  const cy = height / 2;
  let bestAngle = 0;
  let bestEnergy = -1;
  for (let deg = -4; deg <= 4.001; deg += 0.25) {
    const rad2 = deg * Math.PI / 180;
    const sinA2 = Math.sin(rad2);
    const cosA2 = Math.cos(rad2);
    const proj = new Int32Array(height);
    for (let y = 0; y < height; y += step) {
      const off = y * width;
      const dy = y - cy;
      for (let x = 0; x < width; x += step) {
        if (bin[off + x] === 1) {
          const ry = Math.round((x - cx) * sinA2 + dy * cosA2 + cy);
          if (ry >= 0 && ry < height) proj[ry]++;
        }
      }
    }
    let energy = 0;
    for (let y = 0; y < height; y++) {
      energy += proj[y] * proj[y];
    }
    if (energy > bestEnergy) {
      bestEnergy = energy;
      bestAngle = deg;
    }
  }
  if (Math.abs(bestAngle) < 0.3) {
    return { bin, rgba, angleDeg: 0 };
  }
  const rotatedBin = new Uint8Array(width * height);
  const rotatedRgba = new Uint8Array(width * height * 4);
  rotatedRgba.fill(255);
  const rad = -bestAngle * Math.PI / 180;
  const sinA = Math.sin(rad);
  const cosA = Math.cos(rad);
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    const dstOff = y * width;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const sx = Math.round(dx * cosA - dy * sinA + cx);
      const sy = Math.round(dx * sinA + dy * cosA + cy);
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        const srcIdx = sy * width + sx;
        rotatedBin[dstOff + x] = bin[srcIdx];
        const s4 = srcIdx * 4;
        const d4 = (dstOff + x) * 4;
        rotatedRgba[d4] = rgba[s4];
        rotatedRgba[d4 + 1] = rgba[s4 + 1];
        rotatedRgba[d4 + 2] = rgba[s4 + 2];
        rotatedRgba[d4 + 3] = rgba[s4 + 3];
      }
    }
  }
  return { bin: rotatedBin, rgba: rotatedRgba, angleDeg: -bestAngle };
}
function encodeRgbaToPngDataUrl(rgba, width, height) {
  const png = new import_pngjs2.PNG({ width, height });
  png.data.set(rgba);
  const buf = import_pngjs2.PNG.sync.write(png);
  return `data:image/png;base64,${buf.toString("base64")}`;
}
function detectInitialStaffSystems(bin, width, height) {
  const rowCounts = new Int32Array(height);
  for (let y2 = 0; y2 < height; y2++) {
    let count = 0;
    const offset = y2 * width;
    for (let x = 0; x < width; x++) count += bin[offset + x];
    rowCounts[y2] = count;
  }
  const maxRowCount = Math.max(...rowCounts, 1);
  const lineMinPixels = Math.max(width * 0.24, maxRowCount * 0.42);
  const linePeaks = [];
  let y = 0;
  while (y < height) {
    if (rowCounts[y] >= lineMinPixels) {
      const start = y;
      let weightedSum = 0;
      let weightTotal = 0;
      while (y < height && rowCounts[y] >= lineMinPixels * 0.65) {
        weightedSum += y * rowCounts[y];
        weightTotal += rowCounts[y];
        y++;
      }
      const thickness = y - start;
      if (thickness <= 9) {
        linePeaks.push({
          center: Math.round(weightedSum / Math.max(1, weightTotal)),
          thickness
        });
      }
    } else {
      y++;
    }
  }
  const systems = [];
  let i = 0;
  while (i + 4 < linePeaks.length) {
    const c = linePeaks.slice(i, i + 5).map((p) => p.center);
    const diffs = [c[1] - c[0], c[2] - c[1], c[3] - c[2], c[4] - c[3]];
    const avgGap = diffs.reduce((a, b) => a + b, 0) / 4;
    const validGap = avgGap >= 5 && avgGap <= 45;
    const uniform = diffs.every((d) => Math.abs(d - avgGap) <= Math.max(2.5, avgGap * 0.25));
    if (validGap && uniform) {
      const avgThick = linePeaks.slice(i, i + 5).reduce((a, b) => a + b.thickness, 0) / 5;
      const tolY = avgGap >= 7 ? 2 : 1;
      const lineHits = new Uint8Array(width);
      for (let x = 0; x < width; x++) {
        let hits = 0;
        for (const ly of c) {
          for (let dy = -tolY; dy <= tolY; dy++) {
            const yy = ly + dy;
            if (yy >= 0 && yy < height && bin[yy * width + x] === 1) {
              hits++;
              break;
            }
          }
        }
        lineHits[x] = hits;
      }
      let rawLeftX = width - 1;
      let rightX = 0;
      for (let x = 0; x < width; x++) {
        if (lineHits[x] >= 3) {
          if (x < rawLeftX) rawLeftX = x;
          if (x > rightX) rightX = x;
        }
      }
      const sustainWin = Math.max(16, Math.min(48, Math.round(avgGap * 2.2)));
      let leftX = rawLeftX;
      if (rightX - rawLeftX > sustainWin * 2) {
        let coreStart = -1;
        for (let x = rawLeftX; x <= rightX - sustainWin; x++) {
          if (lineHits[x] < 4) continue;
          let strongCols = 0;
          let gapRun = 0;
          let maxGapRun = 0;
          for (let k = 0; k < sustainWin; k++) {
            const h = lineHits[x + k];
            if (h >= 4) strongCols++;
            if (h <= 2) {
              gapRun++;
              if (gapRun > maxGapRun) maxGapRun = gapRun;
            } else {
              gapRun = 0;
            }
          }
          if (strongCols >= Math.ceil(sustainWin * 0.85) && maxGapRun <= 1) {
            coreStart = x;
            break;
          }
        }
        if (coreStart >= 0) {
          let lx = coreStart;
          const maxBack = Math.max(4, Math.round(avgThick * 2 + 4));
          while (lx > rawLeftX && coreStart - lx < maxBack && lineHits[lx - 1] >= 3) {
            lx--;
          }
          leftX = lx;
        }
      }
      if (rightX - leftX > width * 0.2) {
        systems.push({
          id: `sys-${systems.length + 1}`,
          leftX,
          rightX,
          leftTopY: c[0],
          leftBottomY: c[4],
          rightTopY: c[0],
          rightBottomY: c[4],
          lineThickness: Math.max(1, avgThick)
        });
      }
      i += 5;
    } else {
      i += 1;
    }
  }
  return detectSystemAccolades(bin, width, height, systems);
}
function detectSystemAccolades(bin, width, height, systems) {
  if (systems.length === 0) return systems;
  const sorted = [...systems].sort((a, b) => a.leftTopY - b.leftTopY);
  const hasColumnInk = (xCenter, y, halfTol = 1) => {
    if (y < 0 || y >= height) return false;
    const rowOff = y * width;
    for (let dx = -halfTol; dx <= halfTol; dx++) {
      const xx = xCenter + dx;
      if (xx >= 0 && xx < width && bin[rowOff + xx] === 1) return true;
    }
    return false;
  };
  const hasVerticalSpanCoverage = (xMin, xMax, yStart, yEnd, minCoverage) => {
    const ys = Math.max(0, Math.round(yStart));
    const ye = Math.min(height - 1, Math.round(yEnd));
    const total = ye - ys + 1;
    if (total < 6) return 0;
    let bestRatio = 0;
    const xs = Math.max(0, Math.floor(xMin));
    const xe = Math.min(width - 1, Math.ceil(xMax));
    for (let x = xs; x <= xe; x++) {
      let hits = 0;
      for (let y = ys; y <= ye; y++) {
        if (hasColumnInk(x, y, 1)) hits++;
      }
      const ratio = hits / total;
      if (ratio > bestRatio) bestRatio = ratio;
      if (bestRatio >= minCoverage) return bestRatio;
    }
    return bestRatio;
  };
  const detectGrandStaffBraceBetween = (prev, curr, avgGap) => {
    const xBase = Math.min(prev.leftX, curr.leftX);
    const searchRight = Math.max(0, Math.floor(xBase - Math.max(2, avgGap * 0.2)));
    const searchLeft = Math.max(0, Math.floor(xBase - Math.max(24, avgGap * 2.8)));
    if (searchRight - searchLeft < 6) return false;
    const topY = Math.max(0, Math.round(prev.leftTopY));
    const botY = Math.min(height - 1, Math.round(curr.leftBottomY));
    const span = botY - topY;
    if (span < 30) return false;
    const leftmostInkInBand = (y0, y1) => {
      const ys = Math.max(topY, Math.round(y0));
      const ye = Math.min(botY, Math.round(y1));
      let minX = null;
      for (let y = ys; y <= ye; y++) {
        const rowOff = y * width;
        for (let x = searchLeft; x <= searchRight; x++) {
          if (bin[rowOff + x] === 1) {
            if (minX === null || x < minX) minX = x;
            break;
          }
        }
      }
      return minX;
    };
    const midY = (prev.leftBottomY + curr.leftTopY) / 2;
    const bandHalf = Math.max(4, avgGap * 0.6);
    const topQ = leftmostInkInBand(topY + span * 0.12, topY + span * 0.32);
    const botQ = leftmostInkInBand(botY - span * 0.32, botY - span * 0.12);
    const midX = leftmostInkInBand(midY - bandHalf, midY + bandHalf);
    if (topQ === null || botQ === null || midX === null) return false;
    const topBulge = topQ - midX;
    const botBulge = botQ - midX;
    const minBulge = Math.max(3, avgGap * 0.35);
    return topBulge >= minBulge && botBulge >= minBulge && Math.abs(topQ - botQ) <= Math.max(6, avgGap * 0.85);
  };
  const hasStraightOuterBracketBetween = (prev, curr, avgGap) => {
    const xMinBase = Math.min(prev.leftX, curr.leftX);
    const searchRight = Math.max(0, Math.floor(xMinBase - Math.max(3, avgGap * 0.25)));
    const searchLeft = Math.max(0, Math.floor(xMinBase - Math.max(28, avgGap * 3)));
    if (searchRight <= searchLeft) return false;
    const pTop = Math.max(0, Math.round(prev.leftTopY + 2));
    const pBot = Math.min(height - 1, Math.round(prev.leftBottomY - 2));
    const gTop = Math.max(0, Math.round(prev.leftBottomY + 2));
    const gBot = Math.min(height - 1, Math.round(curr.leftTopY - 2));
    const cTop = Math.max(0, Math.round(curr.leftTopY + 2));
    const cBot = Math.min(height - 1, Math.round(curr.leftBottomY - 2));
    if (pBot - pTop < 6 || cBot - cTop < 6) return false;
    const colCoverage = (x, ys, ye) => {
      const len = ye - ys + 1;
      if (len <= 0) return 1;
      let hits = 0;
      for (let y = ys; y <= ye; y++) {
        if (hasColumnInk(x, y, 0)) hits++;
      }
      return hits / len;
    };
    for (let x = searchLeft; x <= searchRight; x++) {
      if (colCoverage(x, gTop, gBot) < 0.85) continue;
      if (colCoverage(x, pTop, pBot) < 0.85) continue;
      if (colCoverage(x, cTop, cBot) < 0.85) continue;
      let separatedFromSpine = false;
      const spineCheckEnd = Math.min(width - 1, Math.floor(xMinBase) - 1);
      for (let gx = x + 1; gx <= spineCheckEnd; gx++) {
        if (colCoverage(gx, gTop, gBot) < 0.35) {
          separatedFromSpine = true;
          break;
        }
      }
      if (!separatedFromSpine) continue;
      return true;
    }
    return false;
  };
  const connected = [];
  const pairIsBrace = [];
  const pairIsBracket = [];
  for (let k = 0; k < sorted.length - 1; k++) {
    const prev = sorted[k];
    const curr = sorted[k + 1];
    const prevGap = Math.max(5, (prev.leftBottomY - prev.leftTopY) / 4);
    const currGap = Math.max(5, (curr.leftBottomY - curr.leftTopY) / 4);
    const avgGap = (prevGap + currGap) / 2;
    const verticalSpace = curr.leftTopY - prev.leftBottomY;
    const leftDiff = Math.abs(prev.leftX - curr.leftX);
    if (verticalSpace < 4 || verticalSpace > Math.max(420, avgGap * 28) || leftDiff > Math.max(48, avgGap * 4.5)) {
      connected.push(false);
      pairIsBrace.push(false);
      pairIsBracket.push(false);
      continue;
    }
    const xMinBase = Math.min(prev.leftX, curr.leftX);
    const xMaxBase = Math.max(prev.leftX, curr.leftX);
    const spineRatio = hasVerticalSpanCoverage(
      xMinBase - Math.max(14, avgGap * 1.4),
      xMaxBase + Math.max(8, avgGap * 0.65),
      prev.leftBottomY + 2,
      curr.leftTopY - 2,
      0.82
    );
    const isBrace = detectGrandStaffBraceBetween(prev, curr, avgGap);
    const isBracket = !isBrace && hasStraightOuterBracketBetween(prev, curr, avgGap);
    const isLinked = spineRatio >= 0.78 || isBracket || isBrace;
    connected.push(isLinked);
    pairIsBrace.push(isBrace);
    pairIsBracket.push(isBracket);
  }
  let accoladeIndex = 1;
  let trackIndex = 1;
  let grandStaffSeq = 1;
  const result = [];
  for (let k = 0; k < sorted.length; k++) {
    const sys = sorted[k];
    const linkedPrev = k > 0 && connected[k - 1];
    if (k > 0 && !linkedPrev) {
      accoladeIndex += 1;
      trackIndex = 1;
    } else if (linkedPrev) {
      trackIndex += 1;
    }
    const bracePrev = k > 0 && pairIsBrace[k - 1];
    const braceNext = k < sorted.length - 1 && pairIsBrace[k];
    const bracketPrev = k > 0 && pairIsBracket[k - 1];
    const bracketNext = k < sorted.length - 1 && pairIsBracket[k];
    let grandStaffGroupId;
    if (bracePrev && result[k - 1]?.grandStaffGroupId) {
      grandStaffGroupId = result[k - 1].grandStaffGroupId;
    } else if (braceNext) {
      grandStaffGroupId = `gs-${accoladeIndex}-${grandStaffSeq++}`;
    }
    result.push({
      ...sys,
      accoladeIndex,
      trackIndex,
      staffGroupType: grandStaffGroupId ? "grand-staff" : bracketPrev || bracketNext ? "bracket" : "single",
      grandStaffGroupId
    });
  }
  return result;
}
function removeStaffLinesForGuidedSystems(bin, width, height, systems) {
  const cleaned = new Uint8Array(bin);
  for (const sys of systems) {
    const maxRun = Math.max(2, Math.ceil((sys.lineThickness || 2) * 2.15));
    const x0 = Math.max(0, Math.round(sys.leftX));
    const x1 = Math.min(width - 1, Math.round(sys.rightX));
    for (let x = x0; x <= x1; x++) {
      const { lines } = getSystemGeometryAtX(sys, x);
      for (const lyFloat of lines) {
        let localY = Math.round(lyFloat);
        if (localY < 0 || localY >= height) continue;
        if (cleaned[localY * width + x] === 0) {
          if (localY > 0 && cleaned[(localY - 1) * width + x] === 1) localY--;
          else if (localY + 1 < height && cleaned[(localY + 1) * width + x] === 1) localY++;
          else continue;
        }
        let top = localY;
        while (top > 0 && cleaned[(top - 1) * width + x] === 1 && localY - top < maxRun + 2) {
          top--;
        }
        let bottom = localY;
        while (bottom < height - 1 && cleaned[(bottom + 1) * width + x] === 1 && bottom - localY < maxRun + 2) {
          bottom++;
        }
        if (bottom - top + 1 <= maxRun) {
          for (let yy = top; yy <= bottom; yy++) {
            cleaned[yy * width + x] = 0;
          }
        }
      }
    }
  }
  return cleaned;
}
function countRegionInk2(img, width, height, x0, y0, x1, y1) {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.min(height - 1, Math.ceil(y1));
  let ink = 0;
  let total = 0;
  for (let y = ys; y <= ye; y++) {
    const off = y * width;
    for (let x = xs; x <= xe; x++) {
      ink += img[off + x];
      total++;
    }
  }
  return { ink, total };
}
function findHeaderClusters2(noStaff, width, height, sys, maxSearchX) {
  const startGeom = getSystemGeometryAtX(sys, sys.leftX);
  const y0 = Math.max(0, Math.floor(startGeom.topY - startGeom.lineGap * 1.6));
  const y1 = Math.min(height - 1, Math.ceil(startGeom.bottomY + startGeom.lineGap * 1.6));
  const xStart = Math.max(0, Math.min(width - 1, Math.round(sys.leftX) + 3));
  const xEnd = Math.min(maxSearchX, Math.round(sys.leftX + startGeom.lineGap * 16));
  const clusters = [];
  let x = xStart;
  while (x < xEnd) {
    let colInk = 0;
    let minY = y1;
    let maxY = y0;
    for (let y = y0; y <= y1; y++) {
      if (noStaff[y * width + x] === 1) {
        colInk++;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (colInk >= 2) {
      const cMinX = x;
      let cMaxX = x;
      let cMinY = minY;
      let cMaxY = maxY;
      let area = colInk;
      let gap = 0;
      x++;
      while (x < xEnd && gap <= 2) {
        let ink = 0;
        let lMinY = y1;
        let lMaxY = y0;
        for (let y = y0; y <= y1; y++) {
          if (noStaff[y * width + x] === 1) {
            ink++;
            if (y < lMinY) lMinY = y;
            if (y > lMaxY) lMaxY = y;
          }
        }
        if (ink >= 1) {
          cMaxX = x;
          if (lMinY < cMinY) cMinY = lMinY;
          if (lMaxY > cMaxY) cMaxY = lMaxY;
          area += ink;
          gap = 0;
        } else {
          gap++;
        }
        x++;
      }
      if (area >= 12 && cMaxX - cMinX >= 2) {
        clusters.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, area });
      }
    } else {
      x++;
    }
  }
  return clusters;
}
function hasRepeatDots(noStaff, width, height, sys, barX, side) {
  const geom = getSystemGeometryAtX(sys, barX);
  const g = geom.lineGap;
  const x0 = side === "right" ? barX + g * 0.25 : barX - g * 1.1;
  const x1 = side === "right" ? barX + g * 1.1 : barX - g * 0.25;
  const dot1 = countRegionInk2(
    noStaff,
    width,
    height,
    x0,
    geom.lines[1] + g * 0.2,
    x1,
    geom.lines[2] - g * 0.2
  );
  const dot2 = countRegionInk2(
    noStaff,
    width,
    height,
    x0,
    geom.lines[2] + g * 0.2,
    x1,
    geom.lines[3] - g * 0.2
  );
  const r1 = dot1.total > 0 ? dot1.ink / dot1.total : 0;
  const r2 = dot2.total > 0 ? dot2.ink / dot2.total : 0;
  return r1 >= 0.14 && dot1.ink >= 4 && r2 >= 0.14 && dot2.ink >= 4;
}
function hasFullStaffSpanOnNoStaff(noStaff, width, height, sys, run) {
  const geom = getSystemGeometryAtX(sys, run.centerX);
  const g = geom.lineGap;
  const x0 = Math.max(0, run.sx - 1);
  const x1 = Math.min(width - 1, run.ex + 1);
  const rowHasInk = (y) => {
    const off = y * width;
    for (let x = x0; x <= x1; x++) {
      if (noStaff[off + x] === 1) return true;
    }
    return false;
  };
  let minSpaceRatio = 1;
  let sumSpaceRatio = 0;
  const pad = Math.max(1, Math.round(g * 0.14));
  for (let i = 0; i < 4; i++) {
    const yA = Math.max(0, Math.round(geom.lines[i] + pad));
    const yB = Math.min(height - 1, Math.round(geom.lines[i + 1] - pad));
    let rows = 0;
    let inkRows = 0;
    for (let y = yA; y <= yB; y++) {
      rows++;
      if (rowHasInk(y)) inkRows++;
    }
    const ratio = rows > 0 ? inkRows / rows : 0;
    if (ratio < minSpaceRatio) minSpaceRatio = ratio;
    sumSpaceRatio += ratio;
  }
  const anchorSpan = Math.max(3, Math.round(g * 0.55));
  const topA = Math.max(0, Math.round(geom.lines[0] + 1));
  const topB = Math.min(height - 1, Math.round(geom.lines[0] + anchorSpan));
  let topRows = 0;
  let topInk = 0;
  for (let y = topA; y <= topB; y++) {
    topRows++;
    if (rowHasInk(y)) topInk++;
  }
  const topAnchorRatio = topRows > 0 ? topInk / topRows : 0;
  const botA = Math.max(0, Math.round(geom.lines[4] - anchorSpan));
  const botB = Math.min(height - 1, Math.round(geom.lines[4] - 1));
  let botRows = 0;
  let botInk = 0;
  for (let y = botA; y <= botB; y++) {
    botRows++;
    if (rowHasInk(y)) botInk++;
  }
  const botAnchorRatio = botRows > 0 ? botInk / botRows : 0;
  return minSpaceRatio >= 0.56 && sumSpaceRatio / 4 >= 0.78 && topAnchorRatio >= 0.42 && botAnchorRatio >= 0.42;
}
function hasAttachedNoteheadToBarRun(noStaff, width, height, sys, run, allRuns) {
  const geom = getSystemGeometryAtX(sys, run.centerX);
  const g = geom.lineGap;
  const rx = Math.max(3, g * 0.5);
  const ry = Math.max(2.4, g * 0.38);
  const yScan0 = Math.max(Math.ceil(ry) + 2, Math.floor(geom.topY - g * 1.6));
  const yScan1 = Math.min(height - Math.ceil(ry) - 2, Math.ceil(geom.bottomY + g * 1.6));
  const yStep = g >= 18 ? 2 : 1;
  for (const side of ["left", "right"]) {
    const bridgeX0 = side === "left" ? Math.max(0, run.sx - 2) : Math.min(width - 1, run.ex + 1);
    const bridgeX1 = side === "left" ? Math.max(0, run.sx - 1) : Math.min(width - 1, run.ex + 2);
    const cxMin = side === "left" ? Math.round(run.sx - rx * 1.55) : Math.round(run.ex + rx * 0.6);
    const cxMax = side === "left" ? Math.round(run.sx - rx * 0.6) : Math.round(run.ex + rx * 1.55);
    const xLo = Math.max(Math.ceil(rx) + 2, cxMin);
    const xHi = Math.min(width - Math.ceil(rx) - 2, cxMax);
    for (let cx = xLo; cx <= xHi; cx++) {
      const hitsOtherBar = allRuns.some(
        (other) => other !== run && cx >= other.sx - 2 && cx <= other.ex + 2
      );
      if (hitsOtherBar) continue;
      for (let cy = yScan0; cy <= yScan1; cy += yStep) {
        const bridge = countRegionInk2(
          noStaff,
          width,
          height,
          bridgeX0,
          cy - ry * 0.65,
          bridgeX1,
          cy + ry * 0.65
        );
        const bridgeRatio = bridge.total > 0 ? bridge.ink / bridge.total : 0;
        if (bridgeRatio < 0.42) continue;
        let innerInk = 0;
        let innerTotal = 0;
        let ringInk = 0;
        let ringTotal = 0;
        const xMin = Math.floor(cx - rx);
        const xMax = Math.ceil(cx + rx);
        const yMin = Math.floor(cy - ry);
        const yMax = Math.ceil(cy + ry);
        for (let y = yMin; y <= yMax; y++) {
          const dy = (y - cy) / ry;
          const off = y * width;
          for (let x = xMin; x <= xMax; x++) {
            const dx = (x - cx) / rx;
            const distSq = dx * dx + dy * dy;
            if (distSq <= 1.05) {
              const val = noStaff[off + x];
              if (distSq <= 0.24) {
                innerInk += val;
                innerTotal++;
              } else {
                ringInk += val;
                ringTotal++;
              }
            }
          }
        }
        if (innerTotal === 0 || ringTotal === 0) continue;
        const innerRatio = innerInk / innerTotal;
        const ringRatio = ringInk / ringTotal;
        const fullRatio = (innerInk + ringInk) / (innerTotal + ringTotal);
        const above = countRegionInk2(
          noStaff,
          width,
          height,
          cx - rx * 0.42,
          cy - ry * 2.2,
          cx + rx * 0.42,
          cy - ry * 1.2
        );
        const below = countRegionInk2(
          noStaff,
          width,
          height,
          cx - rx * 0.42,
          cy + ry * 1.2,
          cx + rx * 0.42,
          cy + ry * 2.2
        );
        const aboveR = above.total > 0 ? above.ink / above.total : 0;
        const belowR = below.total > 0 ? below.ink / below.total : 0;
        if (aboveR >= 0.58 && belowR >= 0.58) continue;
        if (innerRatio >= 0.6 && fullRatio >= 0.52) {
          return true;
        }
        if (innerRatio <= 0.36 && ringRatio >= 0.34) {
          const topArc = countRegionInk2(
            noStaff,
            width,
            height,
            cx - rx * 0.6,
            cy - ry * 1.1,
            cx + rx * 0.6,
            cy - ry * 0.25
          );
          const botArc = countRegionInk2(
            noStaff,
            width,
            height,
            cx - rx * 0.6,
            cy + ry * 0.25,
            cx + rx * 0.6,
            cy + ry * 1.1
          );
          const topR = topArc.total > 0 ? topArc.ink / topArc.total : 0;
          const botR = botArc.total > 0 ? botArc.ink / botArc.total : 0;
          if (topR >= 0.16 && botR >= 0.16) {
            return true;
          }
        }
      }
    }
  }
  return false;
}
function hasAttachedBeamToBarRun(noStaff, width, height, sys, run, allRuns) {
  const geom = getSystemGeometryAtX(sys, run.centerX);
  const g = geom.lineGap;
  const minBeamH = Math.max(3, Math.round(g * 0.28));
  const maxBeamH = Math.max(minBeamH + 2, Math.round(g * 1.05));
  const traceCols = Math.max(7, Math.round(g * 0.95));
  const zones = [
    [
      Math.max(0, Math.floor(geom.topY - g * 2.4)),
      Math.min(height - 1, Math.ceil(geom.topY + g * 1))
    ],
    [
      Math.max(0, Math.floor(geom.bottomY - g * 1)),
      Math.min(height - 1, Math.ceil(geom.bottomY + g * 2.4))
    ]
  ];
  for (const side of ["left", "right"]) {
    const dir = side === "left" ? -1 : 1;
    const startX = side === "left" ? run.sx - 1 : run.ex + 1;
    if (startX < 0 || startX >= width) continue;
    const otherNearby = allRuns.some(
      (other) => other !== run && (side === "left" ? other.ex >= run.sx - traceCols - 2 && other.ex < run.sx : other.sx <= run.ex + traceCols + 2 && other.sx > run.ex)
    );
    if (otherNearby) continue;
    for (const [zTop, zBot] of zones) {
      let y = zTop;
      while (y <= zBot) {
        if (noStaff[y * width + startX] === 1) {
          const rTop = y;
          while (y <= zBot && noStaff[y * width + startX] === 1) y++;
          const rBot = y - 1;
          const h = rBot - rTop + 1;
          if (h >= minBeamH && h <= maxBeamH) {
            let curYMid = (rTop + rBot) / 2;
            let matchedCols = 1;
            const maxStepDy = Math.max(2, Math.round(g * 0.25));
            for (let step = 1; step < traceCols; step++) {
              const cx = startX + dir * step;
              if (cx < 0 || cx >= width) break;
              const s0 = Math.max(0, Math.floor(curYMid - maxBeamH * 0.65 - maxStepDy));
              const s1 = Math.min(height - 1, Math.ceil(curYMid + maxBeamH * 0.65 + maxStepDy));
              let foundMid = null;
              let bestDist = Infinity;
              let sy = s0;
              while (sy <= s1) {
                if (noStaff[sy * width + cx] === 1) {
                  const srTop = sy;
                  while (sy <= s1 && noStaff[sy * width + cx] === 1) sy++;
                  const srBot = sy - 1;
                  const sh = srBot - srTop + 1;
                  const sMid = (srTop + srBot) / 2;
                  const d = Math.abs(sMid - curYMid);
                  if (sh >= minBeamH - 1 && sh <= maxBeamH && d < bestDist) {
                    bestDist = d;
                    foundMid = sMid;
                  }
                } else {
                  sy++;
                }
              }
              if (foundMid !== null) {
                curYMid = foundMid;
                matchedCols++;
              } else {
                break;
              }
            }
            if (matchedCols >= traceCols) {
              return true;
            }
          }
        } else {
          y++;
        }
      }
    }
  }
  return false;
}
function detectGuidedStep2Barlines(session, systems) {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const allBars = [];
  for (const sys of systems) {
    const xStart = Math.max(0, Math.round(sys.leftX));
    const xEnd = Math.min(width - 1, Math.round(sys.rightX));
    const candidateRuns = [];
    const colHits = [];
    for (let x = xStart; x <= xEnd; x++) {
      const geom = getSystemGeometryAtX(sys, x);
      const yTop = Math.max(0, Math.round(geom.topY));
      const yBot = Math.min(height - 1, Math.round(geom.bottomY));
      const staffHeight = Math.max(1, yBot - yTop);
      let ink = 0;
      let longestRun = 0;
      let currentRun = 0;
      let gap = 0;
      for (let y = yTop; y <= yBot; y++) {
        const hasInk = bin[y * width + x] === 1 || x > 0 && bin[y * width + x - 1] === 1 || x + 1 < width && bin[y * width + x + 1] === 1;
        if (hasInk) {
          ink++;
          currentRun++;
          gap = 0;
          if (currentRun > longestRun) longestRun = currentRun;
        } else {
          gap++;
          if (gap <= 1) currentRun++;
          else currentRun = 0;
        }
      }
      if (ink / staffHeight >= 0.85 && longestRun >= staffHeight * 0.84) {
        colHits.push(x);
      }
    }
    let idx = 0;
    while (idx < colHits.length) {
      const sx = colHits[idx];
      let ex = sx;
      while (idx + 1 < colHits.length && colHits[idx + 1] <= ex + 1) {
        idx++;
        ex = colHits[idx];
      }
      const w = ex - sx + 1;
      const localGap = getSystemGeometryAtX(sys, sx).lineGap;
      if (w <= Math.max(12, localGap * 1.15)) {
        candidateRuns.push({ sx, ex, centerX: Math.round((sx + ex) / 2), width: w });
      }
      idx++;
    }
    const rawRuns = candidateRuns.filter(
      (run) => hasFullStaffSpanOnNoStaff(noStaff, width, height, sys, run) && !hasAttachedNoteheadToBarRun(noStaff, width, height, sys, run, candidateRuns) && !hasAttachedBeamToBarRun(noStaff, width, height, sys, run, candidateRuns)
    );
    let rIdx = 0;
    while (rIdx < rawRuns.length) {
      const first = rawRuns[rIdx];
      const localGap = getSystemGeometryAtX(sys, first.centerX).lineGap;
      const next = rawRuns[rIdx + 1];
      const nearStart = first.centerX - sys.leftX < localGap * 2.5;
      if (next && next.centerX - first.centerX <= Math.max(12, localGap * 1.45)) {
        const midX = Math.round((first.centerX + next.centerX) / 2);
        const dotsRight = hasRepeatDots(noStaff, width, height, sys, next.centerX, "right");
        const dotsLeft = hasRepeatDots(noStaff, width, height, sys, first.centerX, "left");
        let kind = "double";
        if (dotsRight) kind = "repeat-start";
        else if (dotsLeft) kind = "repeat-end";
        else if (next.width >= first.width * 1.65 || midX > sys.rightX - localGap * 2.5) {
          kind = "final";
        }
        allBars.push({
          id: `bar-${sys.id}-${allBars.length + 1}`,
          systemId: sys.id,
          x: midX,
          kind
        });
        rIdx += 2;
      } else {
        const dotsRight = hasRepeatDots(noStaff, width, height, sys, first.centerX, "right");
        const dotsLeft = hasRepeatDots(noStaff, width, height, sys, first.centerX, "left");
        let kind = "single";
        if (dotsRight) kind = "repeat-start";
        else if (dotsLeft) kind = "repeat-end";
        else if (first.centerX > sys.rightX - localGap * 1.5 && first.width >= 4) kind = "final";
        if (!nearStart || kind === "repeat-start") {
          allBars.push({
            id: `bar-${sys.id}-${allBars.length + 1}`,
            systemId: sys.id,
            x: first.centerX,
            kind
          });
        }
        rIdx++;
      }
    }
  }
  return allBars;
}
function hasVerticalStem2(noStaff, width, height, cx, cy, lineGap) {
  const minStemLen = Math.round(lineGap * 1.75);
  const maxStemScan = Math.round(lineGap * 4.2);
  const startTolerance = Math.max(5, Math.round(lineGap * 0.55));
  const rightXStart = Math.round(cx + lineGap * 0.25);
  const rightXEnd = Math.round(cx + lineGap * 0.8);
  let bestUpLen = 0;
  let bestUpX = rightXStart;
  for (let x = rightXStart; x <= rightXEnd && x < width; x++) {
    let len = 0;
    for (let dy = 2; dy <= maxStemScan && cy - dy >= 0; dy++) {
      if (noStaff[(cy - dy) * width + x] === 1) {
        len++;
      } else if (len === 0) {
        if (dy >= startTolerance) break;
      } else if (len > 3) {
        if (cy - dy - 1 >= 0 && noStaff[(cy - dy - 1) * width + x] === 1) len++;
        else break;
      } else {
        break;
      }
    }
    if (len > bestUpLen) {
      bestUpLen = len;
      bestUpX = x;
    }
  }
  const leftXStart = Math.round(cx - lineGap * 0.8);
  const leftXEnd = Math.round(cx - lineGap * 0.25);
  let bestDownLen = 0;
  let bestDownX = leftXStart;
  for (let x = Math.max(0, leftXStart); x <= leftXEnd && x < width; x++) {
    let len = 0;
    for (let dy = 2; dy <= maxStemScan && cy + dy < height; dy++) {
      if (noStaff[(cy + dy) * width + x] === 1) {
        len++;
      } else if (len === 0) {
        if (dy >= startTolerance) break;
      } else if (len > 3) {
        if (cy + dy + 1 < height && noStaff[(cy + dy + 1) * width + x] === 1) len++;
        else break;
      } else {
        break;
      }
    }
    if (len > bestDownLen) {
      bestDownLen = len;
      bestDownX = x;
    }
  }
  const hasUp = bestUpLen >= minStemLen;
  const hasDown = bestDownLen >= minStemLen;
  if (hasUp && hasDown) {
    return {
      hasStem: true,
      direction: "both",
      stemLength: bestUpLen,
      tipY: Math.max(0, cy - bestUpLen),
      stemX: bestUpX,
      downStemLength: bestDownLen,
      downTipY: Math.min(height - 1, cy + bestDownLen),
      downStemX: bestDownX
    };
  }
  if (hasUp) {
    return {
      hasStem: true,
      direction: "up",
      stemLength: bestUpLen,
      tipY: Math.max(0, cy - bestUpLen),
      stemX: bestUpX
    };
  }
  if (hasDown) {
    return {
      hasStem: true,
      direction: "down",
      stemLength: bestDownLen,
      tipY: Math.min(height - 1, cy + bestDownLen),
      stemX: bestDownX
    };
  }
  return { hasStem: false, direction: "none", stemLength: 0, tipY: cy, stemX: cx };
}
function estimateHeaderEndXForNoteSearch(noStaff, width, height, sys, firstBarX) {
  const clusters = findHeaderClusters2(noStaff, width, height, sys, firstBarX);
  const startGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  if (clusters.length === 0) return sys.leftX + 4;
  if (clusters[0].minX > sys.leftX + startGap * 4.2) return sys.leftX + 4;
  let endX = clusters[0].maxX + 2;
  for (let i = 1; i < Math.min(clusters.length, 8); i++) {
    const c = clusters[i];
    const w = c.maxX - c.minX;
    const h = c.maxY - c.minY;
    const geom = getSystemGeometryAtX(sys, c.minX);
    const midBand = countRegionInk2(noStaff, width, height, c.minX, geom.lines[2] - 2, c.maxX, geom.lines[2] + 2);
    const topBand = countRegionInk2(noStaff, width, height, c.minX, geom.lines[0], c.maxX, geom.lines[2] - 2);
    const botBand = countRegionInk2(noStaff, width, height, c.minX, geom.lines[2] + 2, c.maxX, geom.lines[4]);
    const midR = midBand.total > 0 ? midBand.ink / midBand.total : 1;
    const topR = topBand.total > 0 ? topBand.ink / topBand.total : 0;
    const botR = botBand.total > 0 ? botBand.ink / botBand.total : 0;
    const isTimeSig = h >= geom.lineGap * 2.8 && h <= geom.lineGap * 4.6 && w >= geom.lineGap * 0.65 && w <= geom.lineGap * 2.6 && topR > 0.14 && botR > 0.14 && midR < Math.min(topR, botR) * 0.65;
    const isAccidental = w >= geom.lineGap * 0.35 && w <= geom.lineGap * 1.4 && h >= geom.lineGap * 1 && h <= geom.lineGap * 2.7 && c.minX < sys.leftX + startGap * 9;
    if (isTimeSig) {
      endX = Math.max(endX, c.maxX + Math.round(geom.lineGap * 0.45));
      break;
    } else if (isAccidental) {
      endX = Math.max(endX, c.maxX + Math.round(geom.lineGap * 0.35));
    } else {
      break;
    }
  }
  return Math.min(firstBarX, endX);
}
function getSystemConfirmedHeaderRects(sys, systems, firstBarX, clefs = [], keyBoxes = [], timeSignature, timeSignatures) {
  const geom = getSystemGeometryAtX(sys, sys.leftX);
  const g = geom.lineGap;
  const rects = [];
  const clef = clefs.find((c) => c.systemId === sys.id);
  if (clef && clef.x < firstBarX) {
    const halfW = clef.width ? Math.max(g * 0.9, clef.width / 2 + 3) : g * 1.25;
    rects.push({
      x0: clef.x - halfW,
      x1: clef.x + halfW,
      y0: Math.min(clef.yTop, geom.topY - g * 0.8) - 3,
      y1: Math.max(clef.yBottom, geom.bottomY + g * 0.8) + 3
    });
  }
  const keyBox = keyBoxes.find((kb) => kb.systemId === sys.id);
  if (keyBox && (keyBox.fifths ?? 0) !== 0 && keyBox.x < firstBarX) {
    rects.push({
      x0: keyBox.x - 3,
      x1: Math.min(firstBarX - 2, keyBox.endX + g * 0.35),
      y0: Math.min(keyBox.yTop, geom.topY - g * 0.6) - 2,
      y1: Math.max(keyBox.yBottom, geom.bottomY + g * 0.6) + 2
    });
  }
  const sysTs = timeSignatures?.find((ts) => ts.systemId === sys.id);
  if (sysTs) {
    if (!sysTs.cleared && sysTs.detectedBy !== "rhythm-fallback" && sysTs.detectedBy !== "inherited" && sysTs.x < firstBarX) {
      rects.push({
        x0: sysTs.x - g * 1.25,
        x1: Math.min(firstBarX - 2, sysTs.x + g * 1.25),
        y0: Math.min(sysTs.yTop, geom.topY) - g * 0.6,
        y1: Math.max(sysTs.yBottom, geom.bottomY) + g * 0.6
      });
    }
  } else {
    const firstAccolade = systems[0]?.accoladeIndex ?? 1;
    const isFirstAccolade = (sys.accoladeIndex ?? 1) === firstAccolade;
    if (isFirstAccolade && timeSignature && !timeSignature.cleared && timeSignature.detectedBy !== "rhythm-fallback" && timeSignature.detectedBy !== "inherited" && timeSignature.x < firstBarX) {
      rects.push({
        x0: timeSignature.x - g * 1.25,
        x1: Math.min(firstBarX - 2, timeSignature.x + g * 1.25),
        y0: Math.min(timeSignature.yTop, geom.topY) - g * 0.6,
        y1: Math.max(timeSignature.yBottom, geom.bottomY) + g * 0.6
      });
    }
  }
  return rects;
}
function maskConfirmedHeaderRegions(noStaff, width, height, systems, barlines, clefs = [], keyBoxes = [], timeSignature, timeSignatures) {
  const hasAnyTimeMask = timeSignature && !timeSignature.cleared && timeSignature.detectedBy !== "rhythm-fallback" && timeSignature.detectedBy !== "inherited" || (timeSignatures ?? []).some(
    (ts) => !ts.cleared && ts.detectedBy !== "rhythm-fallback" && ts.detectedBy !== "inherited"
  );
  if (clefs.length === 0 && keyBoxes.length === 0 && !hasAnyTimeMask) {
    return noStaff;
  }
  const masked = new Uint8Array(noStaff);
  for (const sys of systems) {
    const startGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
    const firstBarX = barlines.filter((b) => b.systemId === sys.id && b.x > sys.leftX + startGap * 4).sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
    const rects = getSystemConfirmedHeaderRects(
      sys,
      systems,
      firstBarX,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    for (const r of rects) {
      const x0 = Math.max(0, Math.floor(r.x0));
      const x1 = Math.min(width - 1, Math.ceil(r.x1));
      const y0 = Math.max(0, Math.floor(r.y0));
      const y1 = Math.min(height - 1, Math.ceil(r.y1));
      for (let y = y0; y <= y1; y++) {
        const off = y * width;
        for (let x = x0; x <= x1; x++) {
          masked[off + x] = 0;
        }
      }
    }
  }
  return masked;
}
function resolveGuidedContentStartX(noStaff, width, height, sys, systems, firstBarX, clefs = [], keyBoxes = [], timeSignature, timeSignatures) {
  let contentStartX = estimateHeaderEndXForNoteSearch(noStaff, width, height, sys, firstBarX);
  const rects = getSystemConfirmedHeaderRects(
    sys,
    systems,
    firstBarX,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  for (const r of rects) {
    contentStartX = Math.max(contentStartX, Math.round(r.x1 + 2));
  }
  return Math.min(firstBarX, contentStartX);
}
function extractGuidedSystemBeams(noStaff, beamMask, width, height, sys, xStart, xEnd) {
  const midGeom = getSystemGeometryAtX(sys, (xStart + xEnd) / 2);
  const lineGap = midGeom.lineGap;
  const minH = Math.max(3, Math.round(lineGap * 0.26));
  const maxH = Math.max(minH + 2, Math.round(lineGap * 0.92));
  const maxBridgeGap = Math.max(4, Math.round(lineGap * 0.42));
  const minSpan = Math.max(10, Math.round(lineGap * 1.48));
  const minPts = Math.max(8, Math.round(lineGap * 0.92));
  let active = [];
  const finished = [];
  const scanStart = Math.max(0, Math.floor(xStart));
  const scanEnd = Math.min(width - 1, Math.ceil(xEnd));
  for (let x = scanStart; x <= scanEnd; x++) {
    const geom = getSystemGeometryAtX(sys, x);
    const yScan0 = Math.max(0, Math.floor(geom.topY - geom.lineGap * 3.8));
    const yScan1 = Math.min(height - 1, Math.ceil(geom.bottomY + geom.lineGap * 3.8));
    const runs = [];
    let y = yScan0;
    while (y <= yScan1) {
      if (noStaff[y * width + x] === 1) {
        const rTop = y;
        while (y <= yScan1 && noStaff[y * width + x] === 1) y++;
        const rBot = y - 1;
        const h = rBot - rTop + 1;
        if (h >= minH && h <= maxH) {
          runs.push({ yTop: rTop, yBot: rBot, h, yMid: (rTop + rBot) / 2 });
        }
      } else {
        y++;
      }
    }
    const stillActive = [];
    for (const ch of active) {
      if (x - ch.lastX > maxBridgeGap) {
        finished.push(ch);
      } else {
        stillActive.push(ch);
      }
    }
    active = stillActive;
    const matchedChains = /* @__PURE__ */ new Set();
    for (const run of runs) {
      let bestChain = null;
      let bestDist = Infinity;
      for (const ch of active) {
        if (matchedChains.has(ch) || x <= ch.lastX) continue;
        const dx = x - ch.lastX;
        const expectedY = ch.lastY + ch.slope * dx;
        const dy = Math.abs(run.yMid - expectedY);
        const maxDy = Math.max(2.2, lineGap * 0.26);
        const maxDh = Math.max(3, lineGap * 0.36);
        if (dy <= maxDy && Math.abs(run.h - ch.avgH) <= maxDh && dy < bestDist) {
          bestDist = dy;
          bestChain = ch;
        }
      }
      if (bestChain) {
        matchedChains.add(bestChain);
        const dx = x - bestChain.lastX;
        const instSlope = Math.max(-0.45, Math.min(0.45, (run.yMid - bestChain.lastY) / dx));
        bestChain.slope = Math.max(
          -0.45,
          Math.min(
            0.45,
            bestChain.pts.length <= 2 ? instSlope * 0.65 : bestChain.slope * 0.72 + instSlope * 0.28
          )
        );
        bestChain.avgH = bestChain.avgH * 0.75 + run.h * 0.25;
        bestChain.lastX = x;
        bestChain.lastY = run.yMid;
        bestChain.pts.push({ x, yTop: run.yTop, yBot: run.yBot });
      } else {
        active.push({
          startX: x,
          lastX: x,
          lastY: run.yMid,
          avgH: run.h,
          slope: 0,
          pts: [{ x, yTop: run.yTop, yBot: run.yBot }]
        });
      }
    }
  }
  for (const ch of active) finished.push(ch);
  const pad = Math.max(1, Math.round(lineGap * 0.16));
  const out = [];
  for (const ch of finished) {
    const span = ch.lastX - ch.startX + 1;
    if (span < minSpan || ch.pts.length < minPts) continue;
    if (ch.pts.length / span < 0.52) continue;
    const meanH = ch.pts.reduce((acc, p) => acc + (p.yBot - p.yTop + 1), 0) / ch.pts.length;
    if (meanH < Math.max(2.7, lineGap * 0.26) || meanH > lineGap * 0.88) continue;
    let spineHits = 0;
    let pIdx = 0;
    for (let x = ch.startX; x <= ch.lastX; x++) {
      while (pIdx + 1 < ch.pts.length && ch.pts[pIdx + 1].x < x) pIdx++;
      const p0 = ch.pts[pIdx];
      const p1 = ch.pts[Math.min(ch.pts.length - 1, pIdx + 1)];
      const t = p1.x > p0.x ? (x - p0.x) / (p1.x - p0.x) : 0;
      const yTop = p0.yTop + (p1.yTop - p0.yTop) * t;
      const yBot = p0.yBot + (p1.yBot - p0.yBot) * t;
      const ry0 = Math.max(0, Math.floor(yTop - 1));
      const ry1 = Math.min(height - 1, Math.ceil(yBot + 1));
      let hit = false;
      for (let y = ry0; y <= ry1; y++) {
        if (noStaff[y * width + x] === 1) {
          hit = true;
          break;
        }
      }
      if (hit) spineHits++;
    }
    if (spineHits / span < 0.8) continue;
    let sumX = 0;
    let sumY = 0;
    let sumXX = 0;
    let sumXY = 0;
    const nPts = ch.pts.length;
    for (const pt of ch.pts) {
      const ym = (pt.yTop + pt.yBot) / 2;
      sumX += pt.x;
      sumY += ym;
      sumXX += pt.x * pt.x;
      sumXY += pt.x * ym;
    }
    const denom = nPts * sumXX - sumX * sumX;
    const rawSlope = Math.abs(denom) > 1e-4 ? (nPts * sumXY - sumX * sumY) / denom : 0;
    const slope = Math.max(-0.42, Math.min(0.42, rawSlope));
    const intercept = sumY / nPts - slope * (sumX / nPts);
    const yAtX = (x) => intercept + slope * x;
    let sumErr = 0;
    let maxErr = 0;
    for (const pt of ch.pts) {
      const ym = (pt.yTop + pt.yBot) / 2;
      const err = Math.abs(ym - yAtX(pt.x));
      sumErr += err;
      if (err > maxErr) maxErr = err;
    }
    const meanErr = sumErr / nPts;
    if (meanErr > Math.max(1.05, lineGap * 0.085) || maxErr > Math.max(2.2, lineGap * 0.18)) {
      continue;
    }
    if (nPts >= 6) {
      const third = Math.max(2, Math.floor(nPts / 3));
      const midEnd = Math.max(third + 1, nPts - third);
      const avgSegment = (from, to) => {
        let sx = 0;
        let sy = 0;
        const cnt = Math.max(1, to - from);
        for (let k = from; k < to; k++) {
          sx += ch.pts[k].x;
          sy += (ch.pts[k].yTop + ch.pts[k].yBot) / 2;
        }
        return { x: sx / cnt, y: sy / cnt };
      };
      const pLeft = avgSegment(0, third);
      const pMid = avgSegment(third, midEnd);
      const pRight = avgSegment(midEnd, nPts);
      const span13 = Math.max(1, pRight.x - pLeft.x);
      const straightMidY = pLeft.y + (pRight.y - pLeft.y) * (pMid.x - pLeft.x) / span13;
      const sag = Math.abs(pMid.y - straightMidY);
      const slopeLeft = (pMid.y - pLeft.y) / Math.max(1, pMid.x - pLeft.x);
      const slopeRight = (pRight.y - pMid.y) / Math.max(1, pRight.x - pMid.x);
      if (sag > Math.max(1.6, lineGap * 0.13) || Math.abs(slopeLeft - slopeRight) > 0.18) {
        continue;
      }
    }
    out.push({
      startX: ch.startX,
      endX: ch.lastX,
      startY: yAtX(ch.startX),
      endY: yAtX(ch.lastX),
      meanThickness: meanH,
      yAtX
    });
    if (beamMask) {
      pIdx = 0;
      const fillStart = Math.max(0, ch.startX - 1);
      const fillEnd = Math.min(width - 1, ch.lastX + 1);
      for (let x = fillStart; x <= fillEnd; x++) {
        while (pIdx + 1 < ch.pts.length && ch.pts[pIdx + 1].x < x) pIdx++;
        const p0 = ch.pts[pIdx];
        const p1 = ch.pts[Math.min(ch.pts.length - 1, pIdx + 1)];
        const clampedX = Math.max(p0.x, Math.min(p1.x, x));
        const t = p1.x > p0.x ? (clampedX - p0.x) / (p1.x - p0.x) : 0;
        const yTop = p0.yTop + (p1.yTop - p0.yTop) * t;
        const yBot = p0.yBot + (p1.yBot - p0.yBot) * t;
        const my0 = Math.max(0, Math.floor(yTop - pad));
        const my1 = Math.min(height - 1, Math.ceil(yBot + pad));
        for (let y = my0; y <= my1; y++) {
          beamMask[y * width + x] = 1;
        }
      }
    }
  }
  return out;
}
function markGuidedSystemBeams(noStaff, beamMask, width, height, sys, xStart, xEnd) {
  extractGuidedSystemBeams(noStaff, beamMask, width, height, sys, xStart, xEnd);
}
function detectGuidedStep3Noteheads(session, systems, barlines, clefs = [], keyFifths = 0, keyBoxes = [], timeSignature, timeSignatures) {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const beamMask = new Uint8Array(width * height);
  const allNoteheads = [];
  for (const sys of systems) {
    const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
    const firstInteriorBar = sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    markGuidedSystemBeams(noStaff, beamMask, width, height, sys, contentStartX, sys.rightX);
  }
  const noBeamNoStaff = new Uint8Array(noStaff);
  for (let i = 0; i < beamMask.length; i++) {
    if (beamMask[i] === 1) noBeamNoStaff[i] = 0;
  }
  for (const sys of systems) {
    const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
    const firstInteriorBar = sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    const boundaries = sysBars.map((b) => b.x).filter((bx) => bx > contentStartX + 12);
    if (boundaries.length === 0 || boundaries[boundaries.length - 1] < sys.rightX - 18) {
      boundaries.push(sys.rightX);
    }
    let prevX = contentStartX;
    for (const endX of boundaries) {
      const midGeom = getSystemGeometryAtX(sys, (prevX + endX) / 2);
      const lineGap = midGeom.lineGap;
      if (endX - prevX < lineGap * 1.4) {
        prevX = endX;
        continue;
      }
      const rx = Math.max(3.2, lineGap * 0.52);
      const ry = Math.max(2.5, lineGap * 0.39);
      const xStart = Math.max(Math.ceil(rx) + 2, Math.floor(prevX + 3));
      const xEnd = Math.min(width - Math.ceil(rx) - 2, Math.ceil(endX - 4));
      const step = lineGap >= 18 ? 2 : 1;
      const raw = [];
      for (let cx = xStart; cx <= xEnd; cx += step) {
        const geom = getSystemGeometryAtX(sys, cx);
        const yTop = Math.max(Math.ceil(ry) + 2, Math.floor(geom.topY - geom.lineGap * 2.4));
        const yBot = Math.min(height - Math.ceil(ry) - 2, Math.ceil(geom.bottomY + geom.lineGap * 2.4));
        for (let cy = yTop; cy <= yBot; cy += step) {
          if (beamMask[cy * width + cx] === 1) continue;
          let innerInk = 0;
          let innerTotal = 0;
          let ringInk = 0;
          let ringTotal = 0;
          const xMin = Math.floor(cx - rx);
          const xMax = Math.ceil(cx + rx);
          const yMin = Math.floor(cy - ry);
          const yMax = Math.ceil(cy + ry);
          for (let y = yMin; y <= yMax; y++) {
            const dy = (y - cy) / ry;
            const off = y * width;
            for (let x = xMin; x <= xMax; x++) {
              const dx = (x - cx) / rx;
              const distSq = dx * dx + dy * dy;
              if (distSq <= 1.05) {
                const val = noBeamNoStaff[off + x];
                if (distSq <= 0.24) {
                  innerInk += val;
                  innerTotal++;
                } else {
                  ringInk += val;
                  ringTotal++;
                }
              }
            }
          }
          if (innerTotal === 0 || ringTotal === 0) continue;
          const innerRatio = innerInk / innerTotal;
          const ringRatio = ringInk / ringTotal;
          const fullRatio = (innerInk + ringInk) / (innerTotal + ringTotal);
          const horizMid = countRegionInk2(noBeamNoStaff, width, height, cx - rx * 0.85, cy - 1, cx + rx * 0.85, cy + 1);
          const horizFill = horizMid.total > 0 ? horizMid.ink / horizMid.total : 0;
          if (innerRatio >= 0.68 && fullRatio >= 0.6 && horizFill >= 0.48) {
            const above = countRegionInk2(bin, width, height, cx - rx * 0.4, cy - ry * 1.9, cx + rx * 0.4, cy - ry * 1.15);
            const below = countRegionInk2(bin, width, height, cx - rx * 0.4, cy + ry * 1.15, cx + rx * 0.4, cy + ry * 1.9);
            const aboveRatio = above.total > 0 ? above.ink / above.total : 1;
            const belowRatio = below.total > 0 ? below.ink / below.total : 1;
            if (aboveRatio < 0.78 || belowRatio < 0.78) {
              raw.push({ cx, cy, fill: "filled", score: fullRatio * 100 + innerRatio * 40 });
            }
          } else if (innerRatio <= 0.36 && ringRatio >= 0.36 && fullRatio >= 0.28) {
            const topOrig = countRegionInk2(bin, width, height, cx - rx * 0.5, cy - ry * 1.15, cx + rx * 0.5, cy - ry * 0.4);
            const botOrig = countRegionInk2(bin, width, height, cx - rx * 0.5, cy + ry * 0.4, cx + rx * 0.5, cy + ry * 1.15);
            const topClean = countRegionInk2(noStaff, width, height, cx - rx * 0.65, cy - ry * 1.05, cx + rx * 0.65, cy - ry * 0.3);
            const botClean = countRegionInk2(noStaff, width, height, cx - rx * 0.65, cy + ry * 0.3, cx + rx * 0.65, cy + ry * 1.05);
            const leftArc = countRegionInk2(noStaff, width, height, cx - rx * 1.1, cy - ry * 0.5, cx - rx * 0.4, cy + ry * 0.5);
            const rightArc = countRegionInk2(noStaff, width, height, cx + rx * 0.4, cy - ry * 0.5, cx + rx * 1.1, cy + ry * 0.5);
            const leftOut = countRegionInk2(noStaff, width, height, cx - rx * 1.65, cy - ry * 0.4, cx - rx * 1.15, cy + ry * 0.4);
            const rightOut = countRegionInk2(noStaff, width, height, cx + rx * 1.15, cy - ry * 0.4, cx + rx * 1.65, cy + ry * 0.4);
            const topR = topOrig.total > 0 ? topOrig.ink / topOrig.total : 0;
            const botR = botOrig.total > 0 ? botOrig.ink / botOrig.total : 0;
            const topCleanR = topClean.total > 0 ? topClean.ink / topClean.total : 0;
            const botCleanR = botClean.total > 0 ? botClean.ink / botClean.total : 0;
            const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
            const rightR = rightArc.total > 0 ? rightArc.ink / rightArc.total : 0;
            const lOutR = leftOut.total > 0 ? leftOut.ink / leftOut.total : 0;
            const rOutR = rightOut.total > 0 ? rightOut.ink / rightOut.total : 0;
            if (topR >= 0.32 && botR >= 0.32 && (topCleanR >= 0.16 || botCleanR >= 0.16) && topCleanR >= 0.08 && botCleanR >= 0.08 && leftR >= 0.28 && rightR >= 0.28 && lOutR < 0.65 && rOutR < 0.65) {
              raw.push({ cx, cy, fill: "hollow", score: ringRatio * 100 + (1 - innerRatio) * 30 });
            }
          }
        }
      }
      raw.sort((a, b) => b.score - a.score);
      const kept = [];
      for (const cand of raw) {
        const overlaps = kept.some(
          (k) => Math.abs(k.cx - cand.cx) < lineGap * 0.92 && Math.abs(k.cy - cand.cy) < lineGap * 0.78
        );
        if (!overlaps) kept.push(cand);
      }
      kept.sort((a, b) => a.cx - b.cx);
      for (const cand of kept) {
        const geom = getSystemGeometryAtX(sys, cand.cx);
        if (cand.fill === "hollow") {
          const sharesColumnWithFilled = kept.some(
            (other) => other.fill === "filled" && Math.abs(other.cx - cand.cx) < geom.lineGap * 1.15 && Math.abs(other.cy - cand.cy) >= geom.lineGap * 0.8
          );
          if (sharesColumnWithFilled) continue;
        }
        const stem = hasVerticalStem2(noStaff, width, height, cand.cx, cand.cy, geom.lineGap);
        if (cand.fill === "filled" && stem.direction === "none") continue;
        if (cand.fill === "hollow" && stem.direction === "none" && (kept.length > 2 || cand.cy < geom.topY - geom.lineGap * 1.2 || cand.cy > geom.bottomY + geom.lineGap * 1.2)) {
          continue;
        }
        if (cand.cy > geom.bottomY + geom.lineGap * 1.15 && !(stem.direction === "up" && stem.tipY <= geom.bottomY + 3)) {
          continue;
        }
        if (cand.cy < geom.topY - geom.lineGap * 1.15 && !(stem.direction === "down" && stem.tipY >= geom.topY - 3)) {
          continue;
        }
        const staffPos = yToStaffPos(sys, cand.cx, cand.cy);
        const snappedY = staffPosToY(sys, cand.cx, staffPos);
        const preliminaryPitch = staffPosToPitch2(staffPos, "treble", 0, "none");
        allNoteheads.push({
          id: `nh-${sys.id}-${allNoteheads.length + 1}`,
          systemId: sys.id,
          x: cand.cx,
          y: snappedY,
          fill: "filled",
          staffPos,
          preliminaryPitch,
          stemDirection: "up",
          stemLength: Math.round(geom.lineGap * 3),
          beamLevel: 0,
          dots: 0,
          noteType: "quarter",
          durationBeats: 1,
          localAccidental: "none"
        });
      }
      prevX = endX;
    }
  }
  return recomputeGuidedNoteheads(allNoteheads, systems, clefs, keyFifths, keyBoxes);
}
function detectBeamLevelForTip(noStaff, width, height, tipY, stemX, dir, lineGap) {
  const y0 = dir === "up" ? tipY - 2 : tipY - Math.round(lineGap * 1.15);
  const y1 = dir === "up" ? tipY + Math.round(lineGap * 1.15) : tipY + 2;
  const rightBox = countRegionInk2(
    noStaff,
    width,
    height,
    stemX + 1,
    y0,
    stemX + Math.round(lineGap * 1.05),
    y1
  );
  const leftBox = countRegionInk2(
    noStaff,
    width,
    height,
    stemX - Math.round(lineGap * 1.05),
    y0,
    stemX - 1,
    y1
  );
  const rightRatio = rightBox.total > 0 ? rightBox.ink / rightBox.total : 0;
  const leftRatio = leftBox.total > 0 ? leftBox.ink / leftBox.total : 0;
  const maxRatio = Math.max(rightRatio, leftRatio);
  const maxInk = Math.max(rightBox.ink, leftBox.ink);
  if (maxRatio >= 0.085 && maxInk >= 7) {
    const checkX = rightRatio >= leftRatio ? stemX + Math.round(lineGap * 0.45) : stemX - Math.round(lineGap * 0.45);
    let transitions = 0;
    if (checkX >= 0 && checkX < width) {
      let inInk = false;
      for (let y = Math.max(0, y0); y <= Math.min(height - 1, y1); y++) {
        const val = noStaff[y * width + checkX] === 1;
        if (val && !inInk) {
          transitions++;
          inInk = true;
        } else if (!val) {
          inInk = false;
        }
      }
    }
    return transitions >= 2 && maxRatio >= 0.25 ? 2 : 1;
  }
  return 0;
}
function isSystemPolyphonic(sys, sysNotes) {
  if (sysNotes.some((n) => n.stemDirection === "both" || n.voice === 2 || n.voice === "both")) {
    return true;
  }
  const avgGap = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  for (let i = 0; i < sysNotes.length; i++) {
    const a = sysNotes[i];
    if (a.stemDirection !== "up" && a.stemDirection !== "down") continue;
    for (let j = i + 1; j < sysNotes.length; j++) {
      const b = sysNotes[j];
      if (Math.abs(a.x - b.x) <= avgGap * 1.65) {
        if (a.stemDirection === "up" && b.stemDirection === "down" || a.stemDirection === "down" && b.stemDirection === "up") {
          return true;
        }
      }
    }
  }
  return false;
}
function hasVerticalStemInkBetween(noStaff, width, height, stemX, y0, y1) {
  const ys = Math.max(0, Math.round(Math.min(y0, y1)));
  const ye = Math.min(height - 1, Math.round(Math.max(y0, y1)));
  const span = ye - ys;
  if (span < 4) return false;
  let hits = 0;
  for (let y = ys; y <= ye; y++) {
    let found = false;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = Math.round(stemX + dx);
      if (xx >= 0 && xx < width && noStaff[y * width + xx] === 1) {
        found = true;
        break;
      }
    }
    if (found) hits++;
  }
  return hits / span >= 0.48;
}
function detectSecondaryBeamAtOffset(noStaff, width, height, xCenter, beamSpineY, side, lineGap) {
  const y0 = side === "up" ? Math.max(0, Math.floor(beamSpineY - 2)) : Math.max(0, Math.floor(beamSpineY - lineGap * 1.15));
  const y1 = side === "up" ? Math.min(height - 1, Math.ceil(beamSpineY + lineGap * 1.15)) : Math.min(height - 1, Math.ceil(beamSpineY + 2));
  for (const offset of [-lineGap * 0.45, lineGap * 0.45]) {
    const cx = Math.round(xCenter + offset);
    if (cx < 0 || cx >= width) continue;
    let transitions = 0;
    let inInk = false;
    for (let y = y0; y <= y1; y++) {
      const val = noStaff[y * width + cx] === 1;
      if (val && !inInk) {
        transitions++;
        inInk = true;
      } else if (!val) {
        inInk = false;
      }
    }
    if (transitions >= 2) return 2;
  }
  return 1;
}
function detectNoteheadFillAt(noBeamNoStaff, bin, noStaff, width, height, cx, cy, lineGap) {
  const rx = Math.max(3.2, lineGap * 0.52);
  const ry = Math.max(2.5, lineGap * 0.39);
  const sampleAt = (ox, oy) => {
    let innerInk = 0;
    let innerTotal = 0;
    let ringInk = 0;
    let ringTotal = 0;
    const xMin = Math.max(0, Math.floor(ox - rx));
    const xMax = Math.min(width - 1, Math.ceil(ox + rx));
    const yMin = Math.max(0, Math.floor(oy - ry));
    const yMax = Math.min(height - 1, Math.ceil(oy + ry));
    for (let y = yMin; y <= yMax; y++) {
      const dy = (y - oy) / ry;
      const off = y * width;
      for (let x = xMin; x <= xMax; x++) {
        const dx = (x - ox) / rx;
        const distSq = dx * dx + dy * dy;
        if (distSq <= 1.05) {
          const val = noBeamNoStaff[off + x];
          if (distSq <= 0.24) {
            innerInk += val;
            innerTotal++;
          } else {
            ringInk += val;
            ringTotal++;
          }
        }
      }
    }
    const innerRatio = innerTotal > 0 ? innerInk / innerTotal : 0;
    const ringRatio = ringTotal > 0 ? ringInk / ringTotal : 0;
    const fullRatio = innerTotal + ringTotal > 0 ? (innerInk + ringInk) / (innerTotal + ringTotal) : 0;
    const horizMid = countRegionInk2(noBeamNoStaff, width, height, ox - rx * 0.85, oy - 1, ox + rx * 0.85, oy + 1);
    const horizFill = horizMid.total > 0 ? horizMid.ink / horizMid.total : 0;
    return { innerRatio, ringRatio, fullRatio, horizFill };
  };
  let best = sampleAt(cx, cy);
  let bestOx = cx;
  let bestOy = cy;
  const maxShift = Math.max(1, Math.round(lineGap * 0.2));
  for (let dy = -maxShift; dy <= maxShift; dy += maxShift) {
    for (let dx = -maxShift; dx <= maxShift; dx += maxShift) {
      if (dx === 0 && dy === 0) continue;
      const s = sampleAt(cx + dx, cy + dy);
      if (s.fullRatio > best.fullRatio) {
        best = s;
        bestOx = cx + dx;
        bestOy = cy + dy;
      }
    }
  }
  if (best.innerRatio >= 0.56 && best.fullRatio >= 0.5 && best.horizFill >= 0.42) {
    return "filled";
  }
  if (best.innerRatio <= 0.4 && best.ringRatio >= 0.28) {
    const topOrig = countRegionInk2(bin, width, height, bestOx - rx * 0.5, bestOy - ry * 1.15, bestOx + rx * 0.5, bestOy - ry * 0.4);
    const botOrig = countRegionInk2(bin, width, height, bestOx - rx * 0.5, bestOy + ry * 0.4, bestOx + rx * 0.5, bestOy + ry * 1.15);
    const leftArc = countRegionInk2(noStaff, width, height, bestOx - rx * 1.1, bestOy - ry * 0.5, bestOx - rx * 0.4, bestOy + ry * 0.5);
    const rightArc = countRegionInk2(noStaff, width, height, bestOx + rx * 0.4, bestOy - ry * 0.5, bestOx + rx * 1.1, bestOy + ry * 0.5);
    const topR = topOrig.total > 0 ? topOrig.ink / topOrig.total : 0;
    const botR = botOrig.total > 0 ? botOrig.ink / botOrig.total : 0;
    const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
    const rightR = rightArc.total > 0 ? rightArc.ink / rightArc.total : 0;
    if (topR >= 0.25 && botR >= 0.25 && leftR >= 0.22 && rightR >= 0.22) {
      return "hollow";
    }
  }
  return best.innerRatio >= 0.44 ? "filled" : "hollow";
}
function detectGuidedStep4Stems(session, systems, noteheads, barlines = [], clefs = [], keyBoxes = [], timeSignature, timeSignatures) {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const beamMask = new Uint8Array(width * height);
  for (const sys of systems) {
    const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
    const firstInteriorBar = sysBars.find((b) => b.x > sys.leftX + getSystemGeometryAtX(sys, sys.leftX).lineGap * 4)?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    markGuidedSystemBeams(noStaff, beamMask, width, height, sys, contentStartX, sys.rightX);
  }
  const noBeamNoStaff = new Uint8Array(noStaff);
  for (let i = 0; i < beamMask.length; i++) {
    if (beamMask[i] === 1) noBeamNoStaff[i] = 0;
  }
  const rawStemByNoteId = /* @__PURE__ */ new Map();
  const mutableNotes = noteheads.map((nh) => {
    const sys = systems.find((s) => s.id === nh.systemId);
    if (!sys) return { ...nh };
    const geom = getSystemGeometryAtX(sys, nh.x);
    const detectedFill = detectNoteheadFillAt(
      noBeamNoStaff,
      bin,
      noStaff,
      width,
      height,
      nh.x,
      nh.y,
      geom.lineGap
    );
    const stem = hasVerticalStem2(noStaff, width, height, nh.x, nh.y, geom.lineGap);
    if (stem.direction === "both") {
      const upBeam = detectedFill === "filled" ? detectBeamLevelForTip(noStaff, width, height, stem.tipY, stem.stemX, "up", geom.lineGap) : 0;
      const downBeam = detectedFill === "filled" ? detectBeamLevelForTip(
        noStaff,
        width,
        height,
        stem.downTipY ?? nh.y,
        stem.downStemX ?? nh.x,
        "down",
        geom.lineGap
      ) : 0;
      rawStemByNoteId.set(nh.id, { stem, upBeam, downBeam, lineGap: geom.lineGap });
      const noteType2 = deriveNoteType(detectedFill, "both", upBeam);
      return {
        ...nh,
        fill: detectedFill,
        stemDirection: "both",
        stemLength: Math.max(Math.round(geom.lineGap * 2.5), stem.stemLength),
        beamLevel: upBeam,
        downStemLength: Math.max(
          Math.round(geom.lineGap * 2.5),
          stem.downStemLength ?? stem.stemLength
        ),
        downBeamLevel: downBeam,
        noteType: noteType2,
        durationBeats: noteTypeToBeats(noteType2, nh.dots)
      };
    }
    const beamLevel = stem.direction !== "none" && detectedFill === "filled" ? detectBeamLevelForTip(
      noStaff,
      width,
      height,
      stem.tipY,
      stem.stemX,
      stem.direction,
      geom.lineGap
    ) : 0;
    rawStemByNoteId.set(nh.id, {
      stem,
      upBeam: stem.direction === "up" ? beamLevel : 0,
      downBeam: stem.direction === "down" ? beamLevel : 0,
      lineGap: geom.lineGap
    });
    const noteType = deriveNoteType(detectedFill, stem.direction, beamLevel);
    return {
      ...nh,
      fill: detectedFill,
      stemDirection: stem.direction,
      stemLength: stem.direction === "none" ? 0 : Math.max(Math.round(geom.lineGap * 2.5), stem.stemLength),
      beamLevel,
      downStemLength: void 0,
      downBeamLevel: void 0,
      noteType,
      durationBeats: noteTypeToBeats(noteType, nh.dots)
    };
  });
  const stackedVoiceDirection = /* @__PURE__ */ new Map();
  for (const sys of systems) {
    const sysColumnNotes = mutableNotes.filter((n) => n.systemId === sys.id).sort((a, b) => a.x - b.x || a.y - b.y);
    const clusters = [];
    for (const nh of sysColumnNotes) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const prevCluster = clusters[clusters.length - 1];
      if (prevCluster && Math.abs(nh.x - prevCluster[0].x) <= g * 1.25) {
        prevCluster.push(nh);
      } else {
        clusters.push([nh]);
      }
    }
    for (const cluster of clusters) {
      if (cluster.length < 2) continue;
      cluster.sort((a, b) => a.y - b.y);
      const hasUpInCluster = cluster.some(
        (n) => n.stemDirection === "up" || n.stemDirection === "both"
      );
      const hasDownInCluster = cluster.some(
        (n) => n.stemDirection === "down" || n.stemDirection === "both"
      );
      if (!hasUpInCluster || !hasDownInCluster) continue;
      const assignSingleSide = (nh, side) => {
        const info = rawStemByNoteId.get(nh.id);
        const g = info?.lineGap ?? getSystemGeometryAtX(sys, nh.x).lineGap;
        const targetBeam = side === "up" ? info?.upBeam ?? nh.beamLevel : info?.downBeam ?? (nh.stemDirection === "down" ? nh.beamLevel : 0);
        const targetLen = side === "up" ? Math.max(Math.round(g * 2.5), info?.stem.stemLength ?? nh.stemLength) : Math.max(
          Math.round(g * 2.5),
          info?.stem.downStemLength ?? nh.downStemLength ?? nh.stemLength
        );
        nh.stemDirection = side;
        nh.stemLength = targetLen;
        nh.beamLevel = targetBeam;
        nh.downStemLength = void 0;
        nh.downBeamLevel = void 0;
        nh.noteType = deriveNoteType(nh.fill, side, targetBeam);
        nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
        stackedVoiceDirection.set(nh.id, side);
      };
      if (cluster.length === 2) {
        const [topNote, botNote] = cluster;
        if (topNote.stemDirection === "both" || topNote.stemDirection === "up") {
          assignSingleSide(topNote, "up");
        }
        if (botNote.stemDirection === "both" || botNote.stemDirection === "down") {
          assignSingleSide(botNote, "down");
        }
      } else {
        const midY = (cluster[0].y + cluster[cluster.length - 1].y) / 2;
        cluster.forEach((nh, idx) => {
          if (idx === 0 && (nh.stemDirection === "both" || nh.stemDirection === "up")) {
            assignSingleSide(nh, "up");
          } else if (idx === cluster.length - 1 && (nh.stemDirection === "both" || nh.stemDirection === "down")) {
            assignSingleSide(nh, "down");
          } else if (nh.stemDirection === "both") {
            assignSingleSide(nh, nh.y <= midY ? "up" : "down");
          } else if (nh.stemDirection === "up" || nh.stemDirection === "down") {
            stackedVoiceDirection.set(nh.id, nh.stemDirection);
          }
        });
      }
    }
  }
  for (const sys of systems) {
    const sysNotes = mutableNotes.filter((n) => n.systemId === sys.id);
    for (const nh of sysNotes) {
      if (nh.stemDirection !== "none") continue;
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const rx = Math.max(4.5, g * 0.54);
      const upAnchor = sysNotes.find((anchor) => {
        if (anchor.id === nh.id) return false;
        if (anchor.stemDirection !== "up" && anchor.stemDirection !== "both") return false;
        if (nh.x <= anchor.x + g * 0.4 || nh.x - anchor.x > g * 1.65) return false;
        if (Math.abs(anchor.staffPos - nh.staffPos) > 2) return false;
        const anchorStemX = rawStemByNoteId.get(anchor.id)?.stem.stemX ?? getNoteheadStemX(anchor, "up", g);
        const expectedLeftStemX = nh.x - rx * 0.9;
        if (Math.abs(anchorStemX - expectedLeftStemX) > g * 0.65) return false;
        const tipY = anchor.y - anchor.stemLength;
        return nh.y >= tipY - g * 0.5 && (nh.y <= anchor.y + g * 0.5 || hasVerticalStemInkBetween(noStaff, width, height, anchorStemX, anchor.y, nh.y));
      });
      if (upAnchor) {
        const anchorTipY = upAnchor.y - upAnchor.stemLength;
        const alignedLen = Math.max(Math.round(g * 2.5), Math.round(nh.y - anchorTipY));
        nh.stemDirection = "up";
        nh.upStemSide = "left";
        nh.stemLength = alignedLen;
        nh.beamLevel = upAnchor.beamLevel;
        nh.noteType = deriveNoteType(nh.fill, "up", upAnchor.beamLevel);
        nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
        continue;
      }
      const downAnchor = sysNotes.find((anchor) => {
        if (anchor.id === nh.id) return false;
        if (anchor.stemDirection !== "down" && anchor.stemDirection !== "both") return false;
        if (anchor.x <= nh.x + g * 0.4 || anchor.x - nh.x > g * 1.65) return false;
        if (Math.abs(anchor.staffPos - nh.staffPos) > 2) return false;
        const aLen = anchor.stemDirection === "both" ? anchor.downStemLength ?? anchor.stemLength : anchor.stemLength;
        const anchorStemX = rawStemByNoteId.get(anchor.id)?.stem.downStemX ?? rawStemByNoteId.get(anchor.id)?.stem.stemX ?? getNoteheadStemX(anchor, "down", g);
        const expectedRightStemX = nh.x + rx * 0.9;
        if (Math.abs(anchorStemX - expectedRightStemX) > g * 0.65) return false;
        const tipY = anchor.y + aLen;
        return nh.y <= tipY + g * 0.5 && (nh.y >= anchor.y - g * 0.5 || hasVerticalStemInkBetween(noStaff, width, height, anchorStemX, nh.y, anchor.y));
      });
      if (downAnchor) {
        const aLen = downAnchor.stemDirection === "both" ? downAnchor.downStemLength ?? downAnchor.stemLength : downAnchor.stemLength;
        const aBeam = downAnchor.stemDirection === "both" ? downAnchor.downBeamLevel ?? downAnchor.beamLevel : downAnchor.beamLevel;
        const anchorTipY = downAnchor.y + aLen;
        const alignedLen = Math.max(Math.round(g * 2.5), Math.round(anchorTipY - nh.y));
        nh.stemDirection = "down";
        nh.downStemSide = "right";
        nh.stemLength = alignedLen;
        nh.beamLevel = aBeam;
        nh.noteType = deriveNoteType(nh.fill, "down", aBeam);
        nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
      }
    }
  }
  const detectedBeams = [];
  for (const sys of systems) {
    const startGeom = getSystemGeometryAtX(sys, sys.leftX);
    const scanStart = Math.max(0, Math.round(sys.leftX + startGeom.lineGap * 2.5));
    const rawSpans = extractGuidedSystemBeams(noStaff, null, width, height, sys, scanStart, sys.rightX);
    const sysNotes = mutableNotes.filter((n) => n.systemId === sys.id && n.fill === "filled");
    for (const span of rawSpans) {
      const midG = getSystemGeometryAtX(sys, (span.startX + span.endX) / 2).lineGap;
      const upGroup = [];
      const downGroup = [];
      for (const nh of sysNotes) {
        const g = getSystemGeometryAtX(sys, nh.x).lineGap;
        if (nh.x < span.startX - g * 0.95 || nh.x > span.endX + g * 0.95) continue;
        const beamY = span.yAtX(nh.x);
        const dy = beamY - nh.y;
        if (Math.abs(dy) < g * 1.1 || Math.abs(dy) > g * 6.5) continue;
        const stackedDir = stackedVoiceDirection.get(nh.id);
        if (dy < 0) {
          if (stackedDir === "down") continue;
          const sx = getNoteheadStemX(nh, "up", g);
          if (hasVerticalStemInkBetween(noStaff, width, height, sx, beamY + 2, nh.y - 2) && !hasVerticalStemInkBetween(noStaff, width, height, sx, beamY - g * 1.95, beamY - g * 0.95)) {
            upGroup.push(nh);
          }
        } else {
          if (stackedDir === "up") continue;
          const sx = getNoteheadStemX(nh, "down", g);
          if (hasVerticalStemInkBetween(noStaff, width, height, sx, nh.y + 2, beamY - 2) && !hasVerticalStemInkBetween(noStaff, width, height, sx, beamY + g * 0.95, beamY + g * 1.95)) {
            downGroup.push(nh);
          }
        }
      }
      const applyBeamGroup = (group, side) => {
        if (group.length < 2) return;
        group.sort((a, b) => a.x - b.x);
        const first = group[0];
        const last = group[group.length - 1];
        if (last.x - first.x < midG * 0.9) return;
        const firstG = getSystemGeometryAtX(sys, first.x).lineGap;
        const lastG = getSystemGeometryAtX(sys, last.x).lineGap;
        const bx0 = Math.round(getNoteheadStemX(first, side, firstG));
        const bx1 = Math.round(getNoteheadStemX(last, side, lastG));
        const by0 = Math.round(span.yAtX(bx0));
        const by1 = Math.round(span.yAtX(bx1));
        let groupMaxLevel = 1;
        let secondaryHits = 0;
        for (const nh of group) {
          const g = getSystemGeometryAtX(sys, nh.x).lineGap;
          const sx = getNoteheadStemX(nh, side, g);
          const targetTipY = span.yAtX(sx);
          const localLvl = detectSecondaryBeamAtOffset(
            noStaff,
            width,
            height,
            sx,
            targetTipY,
            side,
            g
          );
          if (localLvl === 2) secondaryHits++;
        }
        if (secondaryHits >= 2 || group.length === 2 && secondaryHits >= 1) {
          groupMaxLevel = 2;
        }
        const groupIds = group.map((n) => n.id);
        const groupIdSet = new Set(groupIds);
        const existingBeam = detectedBeams.find((bm) => {
          if (bm.systemId !== sys.id || bm.stemSide !== side) return false;
          const shared = bm.noteIds.filter((id) => groupIdSet.has(id)).length;
          return shared >= 2;
        });
        if (existingBeam) {
          existingBeam.beamLevel = 2;
          const curMidY = (existingBeam.startY + existingBeam.endY) / 2;
          const newMidY = (by0 + by1) / 2;
          const isOuter = side === "up" ? newMidY < curMidY : newMidY > curMidY;
          if (isOuter) {
            existingBeam.startX = bx0;
            existingBeam.startY = by0;
            existingBeam.endX = bx1;
            existingBeam.endY = by1;
          }
          const mergedIds = Array.from(/* @__PURE__ */ new Set([...existingBeam.noteIds, ...groupIds]));
          existingBeam.noteIds = mergedIds;
          const targetYFn = (x) => {
            const sp = Math.max(1, existingBeam.endX - existingBeam.startX);
            return existingBeam.startY + (existingBeam.endY - existingBeam.startY) * (x - existingBeam.startX) / sp;
          };
          for (const nh of sysNotes) {
            if (!mergedIds.includes(nh.id)) continue;
            const g = getSystemGeometryAtX(sys, nh.x).lineGap;
            const sx = getNoteheadStemX(nh, side, g);
            const alignedLen = Math.max(Math.round(g * 2), Math.round(Math.abs(targetYFn(sx) - nh.y)));
            if (nh.stemDirection === "both") {
              if (side === "up") {
                nh.stemLength = alignedLen;
                nh.beamLevel = 2;
              } else {
                nh.downStemLength = alignedLen;
                nh.downBeamLevel = 2;
              }
            } else {
              nh.stemDirection = side;
              nh.stemLength = alignedLen;
              nh.beamLevel = 2;
            }
            nh.noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
            nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
          }
          return;
        }
        const unclaimedGroup = group.filter(
          (nh) => !detectedBeams.some(
            (bm) => bm.systemId === sys.id && bm.stemSide === side && bm.noteIds.includes(nh.id)
          )
        );
        if (unclaimedGroup.length < 2) return;
        const uFirst = unclaimedGroup[0];
        const uLast = unclaimedGroup[unclaimedGroup.length - 1];
        const uFirstG = getSystemGeometryAtX(sys, uFirst.x).lineGap;
        const uLastG = getSystemGeometryAtX(sys, uLast.x).lineGap;
        const ubx0 = Math.round(getNoteheadStemX(uFirst, side, uFirstG));
        const ubx1 = Math.round(getNoteheadStemX(uLast, side, uLastG));
        const uby0 = Math.round(span.yAtX(ubx0));
        const uby1 = Math.round(span.yAtX(ubx1));
        for (const nh of unclaimedGroup) {
          const g = getSystemGeometryAtX(sys, nh.x).lineGap;
          const sx = getNoteheadStemX(nh, side, g);
          const targetTipY = span.yAtX(sx);
          const alignedLen = Math.max(Math.round(g * 2), Math.round(Math.abs(targetTipY - nh.y)));
          if (nh.stemDirection === "both") {
            if (side === "up") {
              nh.stemLength = alignedLen;
              nh.beamLevel = groupMaxLevel;
            } else {
              nh.downStemLength = alignedLen;
              nh.downBeamLevel = groupMaxLevel;
            }
          } else {
            nh.stemDirection = side;
            nh.stemLength = alignedLen;
            nh.beamLevel = groupMaxLevel;
          }
          nh.noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
          nh.durationBeats = noteTypeToBeats(nh.noteType, nh.dots);
        }
        detectedBeams.push({
          id: `beam-${sys.id}-${detectedBeams.length + 1}`,
          systemId: sys.id,
          noteIds: unclaimedGroup.map((n) => n.id),
          stemSide: side,
          beamLevel: groupMaxLevel,
          startX: ubx0,
          startY: uby0,
          endX: ubx1,
          endY: uby1
        });
      };
      applyBeamGroup(upGroup, "up");
      applyBeamGroup(downGroup, "down");
    }
  }
  const polySysIds = /* @__PURE__ */ new Set();
  for (const sys of systems) {
    const sysNotes = mutableNotes.filter((n) => n.systemId === sys.id);
    if (isSystemPolyphonic(sys, sysNotes)) {
      polySysIds.add(sys.id);
    }
  }
  const resolvedNotes = mutableNotes.map((nh) => {
    let voices = [1];
    if (nh.stemDirection === "both") {
      voices = [1, 2];
    } else if (polySysIds.has(nh.systemId)) {
      if (nh.stemDirection === "up") voices = [1];
      else if (nh.stemDirection === "down") voices = [2];
      else voices = nh.staffPos >= 4 ? [1] : [2];
    }
    const voice = voicesToLegacyVoice(voices);
    return { ...nh, voices, voice };
  });
  const reconciled = reconcileBeamsAndNoteheads(resolvedNotes, detectedBeams, systems, [], 0);
  return autoBeamFlaggedNotesByRules({
    systems,
    barlines,
    noteheads: reconciled.noteheads,
    beams: reconciled.beams,
    rests: [],
    clefs: [],
    keyFifths: 0
  });
}
function detectGuidedStep5Dots(session, systems, noteheads, barlines = [], beams = [], rests = []) {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const dotMask = new Uint8Array(noStaff);
  const eraseDisc = (cx, cy, rx, ry) => {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(width - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(height - 1, Math.ceil(cy + ry));
    const invRx2 = 1 / Math.max(1, rx * rx);
    const invRy2 = 1 / Math.max(1, ry * ry);
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = dy * dy * invRy2;
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx * invRx2 + dy2 <= 1) {
          dotMask[rowOff + x] = 0;
        }
      }
    }
  };
  const eraseRect = (x0f, y0f, x1f, y1f) => {
    const x0 = Math.max(0, Math.floor(x0f));
    const x1 = Math.min(width - 1, Math.ceil(x1f));
    const y0 = Math.max(0, Math.floor(y0f));
    const y1 = Math.min(height - 1, Math.ceil(y1f));
    for (let y = y0; y <= y1; y++) {
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        dotMask[rowOff + x] = 0;
      }
    }
  };
  const eraseSlopedBand = (x0, y0, x1, y1, halfThick) => {
    const startX = Math.max(0, Math.floor(Math.min(x0, x1) - 2));
    const endX = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + 2));
    const spanX = Math.max(1, x1 - x0);
    for (let x = startX; x <= endX; x++) {
      const t = Math.max(0, Math.min(1, (x - x0) / spanX));
      const cy = y0 + (y1 - y0) * t;
      const yt = Math.max(0, Math.floor(cy - halfThick));
      const yb = Math.min(height - 1, Math.ceil(cy + halfThick));
      for (let y = yt; y <= yb; y++) {
        dotMask[y * width + x] = 0;
      }
    }
  };
  const eraseLedgerLineAt = (cx, lyFloat, halfSpan, maxRun) => {
    const x0 = Math.max(0, Math.floor(cx - halfSpan));
    const x1 = Math.min(width - 1, Math.ceil(cx + halfSpan));
    for (let x = x0; x <= x1; x++) {
      let localY = Math.round(lyFloat);
      if (localY < 0 || localY >= height) continue;
      if (dotMask[localY * width + x] === 0) {
        if (localY > 0 && dotMask[(localY - 1) * width + x] === 1) localY--;
        else if (localY + 1 < height && dotMask[(localY + 1) * width + x] === 1) localY++;
        else continue;
      }
      let top = localY;
      while (top > 0 && dotMask[(top - 1) * width + x] === 1 && localY - top < maxRun + 2) {
        top--;
      }
      let bottom = localY;
      while (bottom < height - 1 && dotMask[(bottom + 1) * width + x] === 1 && bottom - localY < maxRun + 2) {
        bottom++;
      }
      if (bottom - top + 1 <= maxRun) {
        for (let yy = top; yy <= bottom; yy++) {
          dotMask[yy * width + x] = 0;
        }
      }
    }
  };
  const sysMap = new Map(systems.map((s) => [s.id, s]));
  for (const bar of barlines) {
    const sys = sysMap.get(bar.systemId);
    if (!sys) continue;
    const geom = getSystemGeometryAtX(sys, bar.x);
    const hw = Math.max(3, geom.lineGap * 0.24);
    eraseRect(bar.x - hw, geom.topY - geom.lineGap * 0.8, bar.x + hw, geom.bottomY + geom.lineGap * 0.8);
  }
  for (const bm of beams) {
    const sys = sysMap.get(bm.systemId);
    if (!sys) continue;
    const g = getSystemGeometryAtX(sys, (bm.startX + bm.endX) / 2).lineGap;
    const dir = bm.stemSide === "up" ? 1 : -1;
    const layers = Math.max(1, bm.beamLevel);
    const step = g * (layers >= 3 ? 0.42 : 0.48);
    for (let i = 0; i < layers; i++) {
      const off = dir * step * i;
      eraseSlopedBand(
        bm.startX,
        bm.startY + off,
        bm.endX,
        bm.endY + off,
        Math.max(3, g * 0.34)
      );
    }
  }
  for (const nh of noteheads) {
    const sys = sysMap.get(nh.systemId);
    if (!sys) continue;
    const geom = getSystemGeometryAtX(sys, nh.x);
    const g = geom.lineGap;
    const headRx = Math.max(4.5, g * 0.56);
    const headRy = Math.max(3.6, g * 0.45);
    eraseDisc(nh.x, nh.y, headRx, headRy);
    const stemHalfW = Math.max(2, g * 0.16);
    if (nh.stemDirection === "up" || nh.stemDirection === "both") {
      const sx = nh.x + headRx * 0.84;
      const len = nh.stemLength > 0 ? nh.stemLength : g * 3;
      eraseRect(sx - stemHalfW, nh.y - len - g * 0.3, sx + stemHalfW, nh.y + g * 0.2);
    }
    if (nh.stemDirection === "down" || nh.stemDirection === "both") {
      const sx = nh.x - headRx * 0.84;
      const len = nh.stemDirection === "both" ? nh.downStemLength && nh.downStemLength > 0 ? nh.downStemLength : g * 3 : nh.stemLength > 0 ? nh.stemLength : g * 3;
      eraseRect(sx - stemHalfW, nh.y - g * 0.2, sx + stemHalfW, nh.y + len + g * 0.3);
    }
    const ledgerMaxRun = Math.max(2, Math.ceil((sys.lineThickness || 2) * 2.25));
    if (nh.staffPos <= -2) {
      for (let lp = -2; lp >= nh.staffPos; lp -= 2) {
        const ly = staffPosToY(sys, nh.x, lp);
        eraseLedgerLineAt(nh.x, ly, g * 1.65, ledgerMaxRun);
      }
    }
    if (nh.staffPos >= 10) {
      for (let lp = 10; lp <= nh.staffPos; lp += 2) {
        const ly = staffPosToY(sys, nh.x, lp);
        eraseLedgerLineAt(nh.x, ly, g * 1.65, ledgerMaxRun);
      }
    }
  }
  for (const r of rests) {
    const sys = sysMap.get(r.systemId);
    if (!sys) continue;
    const geom = getSystemGeometryAtX(sys, r.x);
    const g = geom.lineGap;
    eraseRect(r.x - g * 0.55, geom.topY - g * 0.2, r.x + g * 0.55, geom.bottomY + g * 0.2);
  }
  const isCollinearThinHorizontalStub = (minX, maxX, cy, maxThick) => {
    const ry = Math.round(cy);
    if (ry < 1 || ry >= height - 1) return false;
    const checkSide = (startX, stepX) => {
      let thinHits = 0;
      for (let k = 1; k <= 6; k++) {
        const x = startX + stepX * k;
        if (x < 0 || x >= width) break;
        let hitY = -1;
        if (noStaff[ry * width + x] === 1) hitY = ry;
        else if (noStaff[(ry - 1) * width + x] === 1) hitY = ry - 1;
        else if (noStaff[(ry + 1) * width + x] === 1) hitY = ry + 1;
        if (hitY < 0) continue;
        let top = hitY;
        while (top > 0 && noStaff[(top - 1) * width + x] === 1 && hitY - top < maxThick + 2) {
          top--;
        }
        let bot = hitY;
        while (bot < height - 1 && noStaff[(bot + 1) * width + x] === 1 && bot - hitY < maxThick + 2) {
          bot++;
        }
        if (bot - top + 1 <= maxThick) {
          thinHits++;
        }
      }
      return thinHits >= 4;
    };
    return checkSide(minX, -1) || checkSide(maxX, 1);
  };
  const visited = new Uint8Array(width * height);
  const queueX = [];
  const queueY = [];
  const dotBlobsBySystem = /* @__PURE__ */ new Map();
  let nextBlobId = 1;
  for (const sys of systems) {
    const blobs = [];
    const avgGap = getSystemGeometryAtX(sys, (sys.leftX + sys.rightX) / 2).lineGap;
    const x0 = Math.max(0, Math.floor(sys.leftX));
    const x1 = Math.min(width - 1, Math.ceil(sys.rightX));
    const topBound = Math.max(
      0,
      Math.floor(Math.min(sys.leftTopY, sys.rightTopY) - avgGap * 3.5)
    );
    const botBound = Math.min(
      height - 1,
      Math.ceil(Math.max(sys.leftBottomY, sys.rightBottomY) + avgGap * 3.5)
    );
    const maxLineThick = Math.max(2, Math.ceil((sys.lineThickness || 2) * 2.15));
    for (let y = topBound; y <= botBound; y++) {
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const idx = rowOff + x;
        if (dotMask[idx] === 0 || visited[idx] === 1) continue;
        visited[idx] = 1;
        queueX.length = 0;
        queueY.length = 0;
        queueX.push(x);
        queueY.push(y);
        let head = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;
        let sumX = 0;
        let sumY = 0;
        let area = 0;
        while (head < queueX.length) {
          const cx2 = queueX[head];
          const cy2 = queueY[head];
          head++;
          area++;
          sumX += cx2;
          sumY += cy2;
          if (cx2 < minX) minX = cx2;
          if (cx2 > maxX) maxX = cx2;
          if (cy2 < minY) minY = cy2;
          if (cy2 > maxY) maxY = cy2;
          if (area > 400) continue;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy2 + dy;
            if (ny < topBound || ny > botBound) continue;
            const nRow = ny * width;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx2 + dx;
              if (nx < x0 || nx > x1) continue;
              const nIdx = nRow + nx;
              if (dotMask[nIdx] === 1 && visited[nIdx] === 0) {
                visited[nIdx] = 1;
                queueX.push(nx);
                queueY.push(ny);
              }
            }
          }
        }
        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const cx = sumX / area;
        const cy = sumY / area;
        const geom = getSystemGeometryAtX(sys, cx);
        const g = geom.lineGap;
        const minDim = Math.max(2, g * 0.16);
        const maxDim = Math.max(6, g * 0.62);
        if (bw < minDim || bw > maxDim || bh < minDim || bh > maxDim) continue;
        const aspect = bw / bh;
        if (aspect < 0.55 || aspect > 1.75) continue;
        const minArea = Math.max(4, Math.round(g * g * 0.032));
        const maxArea = Math.round(g * g * 0.3);
        if (area < minArea || area > maxArea) continue;
        const fillRatio = area / (bw * bh);
        if (fillRatio < 0.5) continue;
        const staffPosFloat = (geom.lines[4] - cy) / (g / 2);
        const nearestEven = Math.round(staffPosFloat / 2) * 2;
        if (Math.abs(staffPosFloat - nearestEven) < 0.22) continue;
        if (isCollinearThinHorizontalStub(minX, maxX, cy, maxLineThick)) continue;
        blobs.push({
          id: nextBlobId++,
          systemId: sys.id,
          cx,
          cy,
          minX,
          maxX,
          minY,
          maxY,
          area,
          claimed: false
        });
      }
    }
    dotBlobsBySystem.set(sys.id, blobs);
  }
  const dotsByNoteId = /* @__PURE__ */ new Map();
  const notesBySystem = /* @__PURE__ */ new Map();
  for (const nh of noteheads) {
    const arr = notesBySystem.get(nh.systemId) ?? [];
    arr.push(nh);
    notesBySystem.set(nh.systemId, arr);
  }
  for (const sys of systems) {
    const sysNotes = [...notesBySystem.get(sys.id) ?? []].sort(
      (a, b) => Math.abs(a.x - b.x) > 1 ? a.x - b.x : b.staffPos - a.staffPos
    );
    const blobs = dotBlobsBySystem.get(sys.id) ?? [];
    for (const nh of sysNotes) {
      const geom = getSystemGeometryAtX(sys, nh.x);
      const g = geom.lineGap;
      let dxMin = g * 0.65;
      let dxMax = g * 2.45;
      let hasNoteAbove = false;
      for (const other of sysNotes) {
        if (other.id === nh.id) continue;
        const odx = other.x - nh.x;
        const ody = other.y - nh.y;
        if (Math.abs(odx) < g * 1.1 && ody < -g * 0.35 && ody > -g * 1.35) {
          hasNoteAbove = true;
        }
        if (odx > g * 0.25 && odx < g * 1.15 && Math.abs(ody) < g * 0.85) {
          dxMin = Math.max(dxMin, odx + g * 0.55);
          dxMax = Math.max(dxMax, odx + g * 2.2);
        }
      }
      const isLineNote = Math.abs(nh.staffPos) % 2 === 0;
      const targetStaffPosCandidates = isLineNote ? hasNoteAbove ? [nh.staffPos - 1, nh.staffPos + 1] : [nh.staffPos + 1, nh.staffPos - 1] : [nh.staffPos];
      let bestBlob = null;
      let bestScore = Infinity;
      for (const blob of blobs) {
        if (blob.claimed) continue;
        const dx = blob.cx - nh.x;
        if (dx < dxMin || dx > dxMax) continue;
        const blobGeom = getSystemGeometryAtX(sys, blob.cx);
        const bg = blobGeom.lineGap;
        const blobStaffPosFloat = (blobGeom.lines[4] - blob.cy) / (bg / 2);
        let minPosDiff = Infinity;
        let prefPenalty = 0;
        for (let ci = 0; ci < targetStaffPosCandidates.length; ci++) {
          const dPos = Math.abs(blobStaffPosFloat - targetStaffPosCandidates[ci]);
          if (dPos < minPosDiff) {
            minPosDiff = dPos;
            prefPenalty = ci === 0 ? 0 : 0.35;
          }
        }
        if (minPosDiff > 0.62) continue;
        const blockedByLaterNote = sysNotes.some((other) => {
          if (other.id === nh.id) return false;
          if (other.x <= nh.x + g * 1.15 || other.x >= blob.cx - g * 0.15) return false;
          return Math.abs(other.y - blob.cy) < g * 0.8;
        });
        if (blockedByLaterNote) continue;
        const idealDx = nh.stemDirection === "up" ? g * 1.35 : g * 1.25;
        const score = Math.abs(dx - idealDx) / g + minPosDiff * 1.4 + prefPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestBlob = blob;
        }
      }
      if (!bestBlob) {
        dotsByNoteId.set(nh.id, 0);
        continue;
      }
      bestBlob.claimed = true;
      let dots = 1;
      const second = blobs.find((cand) => {
        if (cand.claimed) return false;
        const sdx = cand.cx - bestBlob.cx;
        const sdy = Math.abs(cand.cy - bestBlob.cy);
        return sdx >= g * 0.35 && sdx <= g * 1.05 && sdy <= g * 0.32;
      });
      if (second) {
        second.claimed = true;
        dots = 2;
      }
      dotsByNoteId.set(nh.id, dots);
    }
  }
  const dotsByRestId = /* @__PURE__ */ new Map();
  for (const sys of systems) {
    const sysRests = rests.filter((r) => r.systemId === sys.id);
    const blobs = dotBlobsBySystem.get(sys.id) ?? [];
    for (const r of sysRests) {
      const geom = getSystemGeometryAtX(sys, r.x);
      const g = geom.lineGap;
      const dxMin = g * 0.6;
      const dxMax = g * 2.3;
      let bestBlob = null;
      let bestDist = Infinity;
      for (const blob of blobs) {
        if (blob.claimed) continue;
        const dx = blob.cx - r.x;
        if (dx < dxMin || dx > dxMax) continue;
        const dy1 = Math.abs(blob.cy - (geom.lines[1] + g * 0.5));
        const dy2 = Math.abs(blob.cy - (geom.lines[2] + g * 0.5));
        const minDy = Math.min(dy1, dy2);
        if (minDy > g * 0.85) continue;
        if (minDy < bestDist) {
          bestDist = minDy;
          bestBlob = blob;
        }
      }
      if (bestBlob) {
        bestBlob.claimed = true;
        let dots = 1;
        const second = blobs.find((cand) => {
          if (cand.claimed || cand.id === bestBlob.id) return false;
          const sdx = cand.cx - bestBlob.cx;
          const sdy = Math.abs(cand.cy - bestBlob.cy);
          return sdx >= g * 0.35 && sdx <= g * 1.05 && sdy <= g * 0.32;
        });
        if (second) {
          second.claimed = true;
          dots = 2;
        }
        dotsByRestId.set(r.id, dots);
      }
    }
  }
  const updatedNoteheads = noteheads.map((nh) => {
    const dots = dotsByNoteId.get(nh.id) ?? 0;
    const noteType = deriveNoteType(nh.fill, nh.stemDirection, nh.beamLevel);
    return {
      ...nh,
      dots,
      noteType,
      durationBeats: noteTypeToBeats(noteType, dots)
    };
  });
  const updatedRests = rests.map((r) => {
    const dots = dotsByRestId.get(r.id) ?? (r.dots ?? 0);
    return {
      ...r,
      dots,
      durationBeats: noteTypeToBeats(r.restType, dots)
    };
  });
  return { noteheads: updatedNoteheads, rests: updatedRests };
}
function detectGuidedStep6Rests(session, systems, barlines, noteheads, clefs = [], keyBoxes = [], timeSignature, timeSignatures) {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const detectedRests = [];
  for (const sys of systems) {
    const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
    const sysNotes = noteheads.filter((n) => n.systemId === sys.id);
    const startGeom = getSystemGeometryAtX(sys, sys.leftX);
    const firstInteriorBar = sysBars.find((b) => b.x > sys.leftX + startGeom.lineGap * 4)?.x ?? sys.rightX;
    const contentStartX = resolveGuidedContentStartX(
      rawNoStaff,
      width,
      height,
      sys,
      systems,
      firstInteriorBar,
      clefs,
      keyBoxes,
      timeSignature,
      timeSignatures
    );
    const exclusions = [];
    for (const nh of sysNotes) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      exclusions.push({
        x0: nh.x - g * 0.9,
        x1: nh.x + g * (nh.dots === 2 ? 2.55 : nh.dots === 1 ? 1.95 : 0.9),
        y0: nh.y - g * (nh.dots > 0 ? 1.15 : 0.78),
        y1: nh.y + g * (nh.dots > 0 ? 1.15 : 0.78)
      });
      if (nh.stemDirection === "both") {
        const upTipY = nh.y - nh.stemLength;
        const downTipY = nh.y + (nh.downStemLength ?? nh.stemLength);
        exclusions.push({
          x0: nh.x - g * 0.95,
          x1: nh.x + g * (Math.max(nh.beamLevel, nh.downBeamLevel ?? 0) > 0 ? 1.35 : 0.95),
          y0: upTipY - g * 0.55,
          y1: downTipY + g * 0.55
        });
      } else if (nh.stemDirection !== "none") {
        const tipY = nh.stemDirection === "up" ? nh.y - nh.stemLength : nh.y + nh.stemLength;
        exclusions.push({
          x0: nh.x - g * 0.95,
          x1: nh.x + g * (nh.beamLevel > 0 ? 1.35 : 0.95),
          y0: Math.min(nh.y, tipY) - g * 0.55,
          y1: Math.max(nh.y, tipY) + g * 0.55
        });
      }
    }
    const sortedSysNotes = [...sysNotes].sort((a, b) => a.x - b.x);
    for (let i = 0; i < sortedSysNotes.length - 1; i++) {
      const a = sortedSysNotes[i];
      const b = sortedSysNotes[i + 1];
      if (a.beamLevel > 0 && b.beamLevel > 0 && a.stemDirection !== "none" && a.stemDirection === b.stemDirection) {
        const g = getSystemGeometryAtX(sys, (a.x + b.x) / 2).lineGap;
        if (b.x - a.x <= g * 5.8) {
          const tipYa = a.stemDirection === "up" ? a.y - a.stemLength : a.y + a.stemLength;
          const tipYb = b.stemDirection === "up" ? b.y - b.stemLength : b.y + b.stemLength;
          exclusions.push({
            x0: a.x - g * 0.5,
            x1: b.x + g * 0.5,
            y0: Math.min(tipYa, tipYb) - g * 0.75,
            y1: Math.max(tipYa, tipYb) + g * 0.75
          });
        }
      }
    }
    for (const bar of sysBars) {
      const g = getSystemGeometryAtX(sys, bar.x).lineGap;
      exclusions.push({
        x0: bar.x - g * 0.7,
        x1: bar.x + g * 0.7,
        y0: 0,
        y1: height - 1
      });
    }
    const isMasked = (x, y) => exclusions.some((ex) => x >= ex.x0 && x <= ex.x1 && y >= ex.y0 && y <= ex.y1);
    const boundaries = sysBars.map((b) => b.x).filter((bx) => bx > contentStartX + 12);
    if (boundaries.length === 0 || boundaries[boundaries.length - 1] < sys.rightX - 16) {
      boundaries.push(sys.rightX);
    }
    let prevX = contentStartX;
    for (const endX of boundaries) {
      const midGeom = getSystemGeometryAtX(sys, (prevX + endX) / 2);
      const g = midGeom.lineGap;
      if (endX - prevX < g * 1.4) {
        prevX = endX;
        continue;
      }
      const scanX0 = Math.max(1, Math.ceil(prevX + g * 0.45));
      const scanX1 = Math.min(width - 2, Math.floor(endX - g * 0.45));
      const clusters = [];
      let x = scanX0;
      while (x <= scanX1) {
        const colGeom = getSystemGeometryAtX(sys, x);
        const y0 = Math.max(0, Math.floor(colGeom.lines[0] - colGeom.lineGap * 0.35));
        const y1 = Math.min(height - 1, Math.ceil(colGeom.lines[4] + colGeom.lineGap * 0.35));
        let colInk = 0;
        let minY = y1;
        let maxY = y0;
        for (let y = y0; y <= y1; y++) {
          if (noStaff[y * width + x] === 1 && !isMasked(x, y)) {
            colInk++;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
        if (colInk >= 2) {
          const cMinX = x;
          let cMaxX = x;
          let cMinY = minY;
          let cMaxY = maxY;
          let area = colInk;
          let gap = 0;
          x++;
          while (x <= scanX1 && gap <= 2) {
            const cg = getSystemGeometryAtX(sys, x);
            const cy0 = Math.max(0, Math.floor(cg.lines[0] - cg.lineGap * 0.35));
            const cy1 = Math.min(height - 1, Math.ceil(cg.lines[4] + cg.lineGap * 0.35));
            let ink = 0;
            let lMinY = cy1;
            let lMaxY = cy0;
            for (let y = cy0; y <= cy1; y++) {
              if (noStaff[y * width + x] === 1 && !isMasked(x, y)) {
                ink++;
                if (y < lMinY) lMinY = y;
                if (y > lMaxY) lMaxY = y;
              }
            }
            if (ink >= 1) {
              cMaxX = x;
              if (lMinY < cMinY) cMinY = lMinY;
              if (lMaxY > cMaxY) cMaxY = lMaxY;
              area += ink;
              gap = 0;
            } else {
              gap++;
            }
            x++;
          }
          if (area >= 10 && cMaxX - cMinX >= 2) {
            clusters.push({ minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY, area });
          }
        } else {
          x++;
        }
      }
      for (const c of clusters) {
        const cx = Math.round((c.minX + c.maxX) / 2);
        const geom = getSystemGeometryAtX(sys, cx);
        const cg = geom.lineGap;
        const w = c.maxX - c.minX + 1;
        const h = c.maxY - c.minY + 1;
        const boxArea = Math.max(1, w * h);
        const fillRatio = c.area / boxArea;
        const overlapsNote = sysNotes.some(
          (n) => Math.abs(n.x - cx) < cg * 0.9 && c.minY <= n.y + cg * 0.7 && c.maxY >= n.y - cg * 0.7
        );
        if (overlapsNote) continue;
        let restType = null;
        if (w >= cg * 0.65 && w <= cg * 2.1 && h >= 2 && h <= cg * 0.85 && fillRatio >= 0.5 && c.minY >= geom.lines[1] - cg * 0.28 && c.maxY <= geom.lines[2] + cg * 0.28) {
          const midY = (c.minY + c.maxY) / 2;
          const spaceMid = (geom.lines[1] + geom.lines[2]) / 2;
          restType = midY < spaceMid ? "whole" : "half";
        } else if (w >= cg * 0.3 && w <= cg * 1.55 && h >= cg * 1.15 && h <= cg * 3.8 && c.area >= Math.max(14, Math.round(cg * 1.35)) && c.minY >= geom.lines[0] - cg * 0.4 && c.maxY <= geom.lines[4] + cg * 0.4) {
          const thirdH = h / 3;
          const topR = countRegionInk2(noStaff, width, height, c.minX, c.minY, c.maxX, c.minY + thirdH);
          const midR = countRegionInk2(
            noStaff,
            width,
            height,
            c.minX,
            c.minY + thirdH,
            c.maxX,
            c.minY + thirdH * 2
          );
          const botR = countRegionInk2(
            noStaff,
            width,
            height,
            c.minX,
            c.minY + thirdH * 2,
            c.maxX,
            c.maxY
          );
          const topRatio = topR.total > 0 ? topR.ink / topR.total : 0;
          const midRatio = midR.total > 0 ? midR.ink / midR.total : 0;
          const botRatio = botR.total > 0 ? botR.ink / botR.total : 0;
          if (h >= cg * 2.15 && topRatio >= 0.08 && midRatio >= 0.14 && botRatio >= 0.08) {
            const topLeft = countRegionInk2(
              noStaff,
              width,
              height,
              c.minX,
              c.minY,
              cx,
              c.minY + h * 0.45
            );
            const botLeft = countRegionInk2(
              noStaff,
              width,
              height,
              c.minX,
              c.minY + h * 0.45,
              cx,
              c.maxY
            );
            const tlRatio = topLeft.total > 0 ? topLeft.ink / topLeft.total : 0;
            const blRatio = botLeft.total > 0 ? botLeft.ink / botLeft.total : 0;
            restType = tlRatio > 0.34 && blRatio > 0.28 && midRatio < 0.34 ? "16th" : "quarter";
          } else if (h >= cg * 1.15 && h < cg * 2.2 && c.minY >= geom.lines[1] - cg * 0.45 && c.maxY <= geom.lines[3] + cg * 0.55) {
            restType = "eighth";
          }
        }
        if (!restType) continue;
        if (detectedRests.some(
          (r) => r.systemId === sys.id && Math.abs(r.x - cx) < cg * 0.9
        )) {
          continue;
        }
        let dots = 0;
        const restMidY = (geom.lines[1] + geom.lines[3]) / 2;
        const dotRegion = countRegionInk2(
          noStaff,
          width,
          height,
          c.maxX + 2,
          restMidY - cg * 0.55,
          c.maxX + Math.round(cg * 0.95),
          restMidY + cg * 0.55
        );
        if (dotRegion.total > 0 && dotRegion.ink >= 4) {
          const dr = dotRegion.ink / dotRegion.total;
          if (dr >= 0.06 && dr <= 0.42) {
            dots = 1;
          }
        }
        const restY = restType === "whole" ? Math.round(geom.lines[1] + cg * 0.25) : restType === "half" ? Math.round(geom.lines[2] - cg * 0.25) : Math.round(geom.lines[2]);
        const isPolySys = isSystemPolyphonic(sys, sysNotes);
        const restMidPosY = (c.minY + c.maxY) / 2;
        const voice = isPolySys && restMidPosY > geom.lines[2] + cg * 0.35 ? 2 : 1;
        detectedRests.push({
          id: `rest-${sys.id}-${detectedRests.length + 1}`,
          systemId: sys.id,
          x: cx,
          y: restY,
          restType,
          dots,
          durationBeats: noteTypeToBeats(restType, dots),
          voice
        });
      }
      prevX = endX;
    }
  }
  return detectedRests;
}
function detectGuidedStep7Arcs(session, systems, barlines, noteheads, beams = []) {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const arcs = [];
  for (const sys of systems) {
    const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
    const sysNotes = noteheads.filter((n) => n.systemId === sys.id).sort((a, b) => a.x - b.x);
    const sysBeams = beams.filter((b) => b.systemId === sys.id);
    if (sysNotes.length < 2) continue;
    const isPolySys = isSystemPolyphonic(sys, sysNotes);
    const beamByUpNoteId = /* @__PURE__ */ new Map();
    const beamByDownNoteId = /* @__PURE__ */ new Map();
    for (const bm of sysBeams) {
      const targetMap = bm.stemSide === "up" ? beamByUpNoteId : beamByDownNoteId;
      for (const id of bm.noteIds) {
        if (!targetMap.has(id)) targetMap.set(id, bm);
      }
    }
    const exclusions = [];
    const beamExclusions = [];
    for (const nh of sysNotes) {
      const g = getSystemGeometryAtX(sys, nh.x).lineGap;
      const rx = Math.max(4.5, g * 0.54);
      exclusions.push({
        x0: nh.x - g * 0.72,
        x1: nh.x + g * (nh.dots > 0 ? 1.55 : 0.72),
        y0: nh.y - g * 0.62,
        y1: nh.y + g * 0.62
      });
      if (nh.stemDirection === "up" || nh.stemDirection === "both") {
        const sx = nh.x + rx * 0.9;
        exclusions.push({
          x0: sx - g * 0.22,
          x1: sx + g * 0.22,
          y0: nh.y - nh.stemLength - g * 0.08,
          y1: nh.y
        });
      }
      if (nh.stemDirection === "down" || nh.stemDirection === "both") {
        const sx = nh.x - rx * 0.9;
        const dLen = nh.stemDirection === "both" ? nh.downStemLength ?? nh.stemLength : nh.stemLength;
        exclusions.push({
          x0: sx - g * 0.22,
          x1: sx + g * 0.22,
          y0: nh.y,
          y1: nh.y + dLen + g * 0.08
        });
      }
    }
    for (const bm of sysBeams) {
      const g = getSystemGeometryAtX(sys, (bm.startX + bm.endX) / 2).lineGap;
      beamExclusions.push({
        minX: Math.min(bm.startX, bm.endX) - g * 0.22,
        maxX: Math.max(bm.startX, bm.endX) + g * 0.22,
        startX: bm.startX,
        endX: bm.endX,
        startY: bm.startY,
        endY: bm.endY,
        padAbove: bm.stemSide === "down" && bm.beamLevel === 2 ? g * 0.82 : g * 0.24,
        padBelow: bm.stemSide === "up" && bm.beamLevel === 2 ? g * 0.82 : g * 0.24
      });
    }
    for (const bar of sysBars) {
      const g = getSystemGeometryAtX(sys, bar.x).lineGap;
      exclusions.push({
        x0: bar.x - g * 0.35,
        x1: bar.x + g * 0.35,
        y0: 0,
        y1: height - 1
      });
    }
    const isMasked = (x, y) => {
      if (exclusions.some((ex) => x >= ex.x0 && x <= ex.x1 && y >= ex.y0 && y <= ex.y1)) {
        return true;
      }
      for (const b of beamExclusions) {
        if (x < b.minX || x > b.maxX) continue;
        const span = b.endX - b.startX;
        const t = Math.abs(span) > 1 ? (x - b.startX) / span : 0;
        const by = b.startY + (b.endY - b.startY) * t;
        if (y >= by - b.padAbove && y <= by + b.padBelow) {
          return true;
        }
      }
      return false;
    };
    const getOuterAnchor = (nh, gNh, placement, edge) => {
      const dir = placement === "above" ? -1 : 1;
      const rx = Math.max(4.5, gNh * 0.54);
      const bmRef = placement === "above" ? beamByUpNoteId.get(nh.id) : beamByDownNoteId.get(nh.id);
      if (bmRef) {
        const sx = placement === "above" ? nh.x + rx * 0.9 : nh.x - rx * 0.9;
        const sp = bmRef.endX - bmRef.startX;
        const t = Math.abs(sp) > 1 ? (sx - bmRef.startX) / sp : 0;
        const by = bmRef.startY + (bmRef.endY - bmRef.startY) * t;
        return {
          x: sx + (edge === "start" ? 1 : -1),
          y: Math.min(placement === "above" ? nh.y - gNh * 0.65 : Infinity, by + dir * gNh * 0.36) * (placement === "above" ? 1 : 0) + Math.max(placement === "below" ? nh.y + gNh * 0.65 : -Infinity, by + dir * gNh * 0.36) * (placement === "below" ? 1 : 0),
          hasOuterFeature: true
        };
      }
      if (placement === "above" && (nh.stemDirection === "up" || nh.stemDirection === "both")) {
        const sx = nh.x + rx * 0.9;
        return {
          x: sx + (edge === "start" ? 1 : -1),
          y: nh.y - nh.stemLength - gNh * 0.24,
          hasOuterFeature: true
        };
      }
      if (placement === "below" && (nh.stemDirection === "down" || nh.stemDirection === "both")) {
        const sx = nh.x - rx * 0.9;
        const dLen = nh.stemDirection === "both" ? nh.downStemLength ?? nh.stemLength : nh.stemLength;
        return {
          x: sx + (edge === "start" ? 1 : -1),
          y: nh.y + dLen + gNh * 0.24,
          hasOuterFeature: true
        };
      }
      return {
        x: nh.x + (edge === "start" ? gNh * 0.25 : -gNh * 0.25),
        y: nh.y + dir * gNh * 0.65,
        hasOuterFeature: false
      };
    };
    const usedAbove = /* @__PURE__ */ new Set();
    const usedBelow = /* @__PURE__ */ new Set();
    for (let i = 0; i < sysNotes.length; i++) {
      const a = sysNotes[i];
      const gA = getSystemGeometryAtX(sys, a.x).lineGap;
      const vA = a.voice ?? (a.stemDirection === "down" && isPolySys ? 2 : 1);
      for (const placement of ["above", "below"]) {
        if (placement === "above" && usedAbove.has(a.id)) continue;
        if (placement === "below" && usedBelow.has(a.id)) continue;
        if (isPolySys) {
          if (placement === "above" && vA === 2) continue;
          if (placement === "below" && vA === 1) continue;
        }
        let bestCand = null;
        for (let j = i + 1; j < sysNotes.length; j++) {
          const b = sysNotes[j];
          const dx = b.x - a.x;
          if (dx < gA * 1.15) continue;
          if (dx > gA * 15.5) break;
          const barsBetween = sysBars.filter((bar) => bar.x > a.x + 2 && bar.x < b.x - 2).length;
          if (barsBetween > 1) break;
          if (j - i > 7) continue;
          const vB = b.voice ?? (b.stemDirection === "down" && isPolySys ? 2 : 1);
          if (isPolySys) {
            if (placement === "above" && vB === 2) continue;
            if (placement === "below" && vB === 1) continue;
          }
          const gB = getSystemGeometryAtX(sys, b.x).lineGap;
          const gMid = getSystemGeometryAtX(sys, (a.x + b.x) / 2).lineGap;
          const dir = placement === "above" ? -1 : 1;
          const sharedSameSideBeam = sysBeams.some(
            (bm) => (placement === "above" && bm.stemSide === "up" || placement === "below" && bm.stemSide === "down") && bm.noteIds.includes(a.id) && bm.noteIds.includes(b.id)
          );
          const anchorModes = [];
          if (!sharedSameSideBeam) {
            anchorModes.push({
              x0: a.x + gA * 0.25,
              y0: a.y + dir * gA * 0.65,
              x1: b.x - gB * 0.25,
              y1: b.y + dir * gB * 0.65
            });
          }
          const outA = getOuterAnchor(a, gA, placement, "start");
          const outB = getOuterAnchor(b, gB, placement, "end");
          if (outA.hasOuterFeature || outB.hasOuterFeature) {
            if (outB.x - outA.x >= gA * 0.9) {
              anchorModes.push({
                x0: outA.x,
                y0: outA.y,
                x1: outB.x,
                y1: outB.y
              });
            }
          }
          for (const anc of anchorModes) {
            for (const archMult of [0.75, 1.25, 1.75]) {
              const archH = gMid * archMult;
              const ctrlX = (anc.x0 + anc.x1) / 2;
              const ctrlY = (anc.y0 + anc.y1) / 2 + dir * archH * 1.45;
              const samples = Math.max(14, Math.min(34, Math.round((anc.x1 - anc.x0) / 3)));
              let validSamples = 0;
              let inkHits = 0;
              let flatChordHits = 0;
              let apexHit = false;
              for (let s = 1; s < samples; s++) {
                const t = s / samples;
                if (t < 0.14 || t > 0.86) continue;
                const u = 1 - t;
                const px = u * u * anc.x0 + 2 * u * t * ctrlX + t * t * anc.x1;
                const py = u * u * anc.y0 + 2 * u * t * ctrlY + t * t * anc.y1;
                if (px < 1 || px >= width - 1 || py < 1 || py >= height - 1) continue;
                if (isMasked(px, py)) continue;
                validSamples++;
                let hit = false;
                const iy = Math.round(py);
                const ix = Math.round(px);
                for (let dy = -2; dy <= 2; dy++) {
                  const yy = iy + dy;
                  if (yy >= 0 && yy < height && noStaff[yy * width + ix] === 1) {
                    hit = true;
                    break;
                  }
                }
                if (hit) {
                  inkHits++;
                  if (t >= 0.38 && t <= 0.62) apexHit = true;
                }
                const fy = anc.y0 + (anc.y1 - anc.y0) * t;
                if (!isMasked(px, fy)) {
                  const fiy = Math.round(fy);
                  if (fiy >= 0 && fiy < height && noStaff[fiy * width + ix] === 1) {
                    flatChordHits++;
                  }
                }
              }
              if (validSamples < 8 || !apexHit) continue;
              const curveRatio = inkHits / validSamples;
              const flatRatio = flatChordHits / validSamples;
              if (curveRatio >= 0.56 && curveRatio > flatRatio + 0.22) {
                const spanBonus = Math.min(8, (j - i - 1) * 1.6);
                const score = curveRatio * 100 - flatRatio * 40 + spanBonus;
                if (!bestCand || score > bestCand.score) {
                  bestCand = {
                    j,
                    b,
                    archHeight: Math.round(archH),
                    score
                  };
                }
              }
            }
          }
        }
        if (bestCand) {
          const b = bestCand.b;
          const kind = a.staffPos === b.staffPos && Math.abs(b.x - a.x) <= gA * 9.5 ? "tie" : "slur";
          const voice = isPolySys ? placement === "below" ? 2 : 1 : a.voice === 2 && b.voice === 2 ? 2 : a.voice === 1 && b.voice === 1 ? 1 : placement === "below" && (a.stemDirection === "down" || b.stemDirection === "down") ? 2 : 1;
          arcs.push({
            id: `arc-${sys.id}-${arcs.length + 1}`,
            systemId: sys.id,
            kind,
            startNoteId: a.id,
            endNoteId: b.id,
            placement,
            archHeight: Math.max(8, bestCand.archHeight),
            voice
          });
          const targetUsed = placement === "above" ? usedAbove : usedBelow;
          targetUsed.add(a.id);
          if (bestCand.j - i >= 2) {
            for (let k = i + 1; k < bestCand.j; k++) {
              const midV = sysNotes[k].voice ?? 1;
              if (!isPolySys || midV === voice || midV === "both") {
                targetUsed.add(sysNotes[k].id);
              }
            }
          }
        }
      }
    }
  }
  return arcs;
}
function countMaxVerticalRun(img, width, x0, x1, y0, y1, maxGap = 2) {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.max(ys, Math.ceil(y1));
  const targetH = Math.max(1, ye - ys + 1);
  let maxRun = 0;
  let barCols = 0;
  let barClusters = 0;
  let inBar = false;
  let gapCols = 0;
  for (let x = xs; x <= xe; x++) {
    let bestColRun = 0;
    let run = 0;
    let gap = 0;
    for (let y = ys; y <= ye; y++) {
      if (img[y * width + x] === 1) {
        run += 1 + gap;
        gap = 0;
        if (run > bestColRun) bestColRun = run;
      } else if (run > 0 && gap < maxGap) {
        gap++;
      } else {
        run = 0;
        gap = 0;
      }
    }
    if (bestColRun > maxRun) maxRun = bestColRun;
    if (bestColRun >= targetH * 0.72) {
      barCols++;
      if (!inBar) {
        barClusters++;
        inBar = true;
      }
      gapCols = 0;
    } else if (inBar) {
      gapCols++;
      if (gapCols >= 1) inBar = false;
    }
  }
  return { maxRun, barCols, barClusters };
}
function classifyClefGroup(noStaff, width, height, geom, minX, maxX, minY, maxY) {
  const g = geom.lineGap;
  const staffH = Math.max(1, geom.lines[4] - geom.lines[0]);
  const boxW = Math.max(1, maxX - minX + 1);
  const topLine = geom.lines[0];
  const botLine = geom.lines[4];
  const density = (x0, y0, x1, y1) => {
    const res = countRegionInk2(noStaff, width, height, x0, y0, x1, y1);
    return res.total > 0 ? res.ink / res.total : 0;
  };
  let effMinY = maxY;
  let effMaxY = minY;
  const scanTop = Math.max(0, Math.floor(minY));
  const scanBot = Math.min(height - 1, Math.ceil(maxY));
  for (let y = scanTop; y <= scanBot; y++) {
    let rowInk = 0;
    const off = y * width;
    for (let x = minX; x <= maxX; x++) {
      if (noStaff[off + x] === 1) rowInk++;
    }
    if (rowInk >= 2) {
      if (y < effMinY) effMinY = y;
      if (y > effMaxY) effMaxY = y;
    }
  }
  if (effMinY > effMaxY) {
    effMinY = minY;
    effMaxY = maxY;
  }
  const topProtrude = (topLine - effMinY) / g;
  const botProtrude = (effMaxY - botLine) / g;
  const leftZoneEnd = minX + Math.max(4, Math.min(boxW * 0.48, g * 1.1));
  const leftBar = countMaxVerticalRun(noStaff, width, minX, leftZoneEnd, topLine + 1, botLine - 1, 2);
  const leftBarFrac = leftBar.maxRun / staffH;
  const upperLeftInk = density(minX, topLine, minX + boxW * 0.35, geom.lines[2]);
  const lowerLeftInk = density(minX, geom.lines[2], minX + boxW * 0.35, botLine);
  const upperHalfInk = density(minX, topLine, maxX, geom.lines[2]);
  const lowerHalfInk = density(minX, geom.lines[2], maxX, botLine);
  const botSpaceInk = density(minX, geom.lines[3] + g * 0.38, maxX, botLine + g * 0.12);
  const lowerBandInk = density(minX, geom.lines[3], maxX, botLine);
  const rightUpperInk = density(minX + boxW * 0.45, topLine, maxX, geom.lines[2]);
  const rightLowerInk = density(minX + boxW * 0.45, geom.lines[2], maxX, botLine);
  const dotZoneX0 = Math.max(minX + boxW * 0.58, maxX - g * 0.72);
  const space1DotInk = density(dotZoneX0, geom.lines[0] + g * 0.12, maxX, geom.lines[1] - g * 0.08);
  const space2DotInk = density(dotZoneX0, geom.lines[1] + g * 0.12, maxX, geom.lines[2] - g * 0.08);
  const onLine1Right = density(dotZoneX0, geom.lines[1] - g * 0.1, maxX, geom.lines[1] + g * 0.1);
  const hasBassDots = space1DotInk >= 0.09 && space2DotInk >= 0.09 && onLine1Right < Math.min(space1DotInk, space2DotInk) * 0.9;
  const aboveStaffInk = density(minX, Math.max(0, topLine - g * 1.6), maxX, topLine - g * 0.32);
  const belowStaffInk = density(minX, botLine + g * 0.32, maxX, Math.min(height - 1, botLine + g * 1.6));
  let scoreAlto = 0;
  if (topProtrude <= 0.35 && botProtrude <= 0.35) scoreAlto += 2.6;
  else if (topProtrude > 0.65 || botProtrude > 0.65) scoreAlto -= 3.8;
  if (leftBarFrac >= 0.8) scoreAlto += 4.2;
  else if (leftBarFrac >= 0.68) scoreAlto += 2.4;
  else if (leftBarFrac < 0.52) scoreAlto -= 2.4;
  if (leftBar.barClusters >= 2) scoreAlto += 3;
  if (upperLeftInk >= 0.32 && lowerLeftInk >= 0.32) scoreAlto += 2;
  if (lowerBandInk >= 0.16 && botSpaceInk >= 0.1) scoreAlto += 1.6;
  if (rightUpperInk >= 0.12 && rightLowerInk >= 0.12 && Math.abs(upperHalfInk - lowerHalfInk) <= 0.22) {
    scoreAlto += 1.4;
  }
  if (botSpaceInk < 0.06 && leftBarFrac < 0.6) scoreAlto -= 3;
  let scoreBass = 0;
  if (topProtrude <= 0.38) scoreBass += 1.4;
  else if (topProtrude > 0.62) scoreBass -= 3.2;
  if (botSpaceInk < 0.08) scoreBass += 3.6;
  else if (botSpaceInk < 0.15) scoreBass += 1.6;
  else if (botSpaceInk >= 0.24) scoreBass -= 2.8;
  if (botProtrude <= -0.32) scoreBass += 2.8;
  else if (botProtrude > 0.32) scoreBass -= 2.6;
  if (hasBassDots) scoreBass += 2.4;
  else if (space1DotInk >= 0.1 && space2DotInk >= 0.1) scoreBass += 1.2;
  if (upperLeftInk >= lowerLeftInk * 1.45 + 0.04) scoreBass += 1.6;
  if (leftBarFrac >= 0.78) scoreBass -= 3.8;
  if (leftBar.barClusters >= 2 && lowerBandInk >= 0.18) scoreBass -= 3.2;
  let scoreTreble = 0;
  if (topProtrude >= 0.52) scoreTreble += 3.6;
  else if (topProtrude >= 0.34) scoreTreble += 1.5;
  else if (topProtrude <= 0.18) scoreTreble -= 2;
  if (botProtrude >= 0.4) scoreTreble += 2.6;
  else if (botProtrude >= 0.24) scoreTreble += 0.9;
  if (aboveStaffInk >= 0.06) scoreTreble += 1.4;
  if (belowStaffInk >= 0.05) scoreTreble += 1;
  if (leftBarFrac >= 0.78) scoreTreble -= 3.2;
  if (leftBar.barClusters >= 2 && topProtrude < 0.35) scoreTreble -= 3.2;
  if (botSpaceInk < 0.08 && botProtrude < -0.2) scoreTreble -= 3.2;
  if (lowerHalfInk >= 0.16 && upperHalfInk >= 0.12) scoreTreble += 0.6;
  if (scoreAlto >= scoreBass && scoreAlto >= scoreTreble) return "alto";
  if (scoreBass >= scoreTreble) return "bass";
  return "treble";
}
function detectGuidedStep8Clefs(session, systems, barlines) {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const clefs = [];
  for (const sys of systems) {
    const geom = getSystemGeometryAtX(sys, sys.leftX);
    const g = geom.lineGap;
    const firstBar = barlines.filter((b) => b.systemId === sys.id && b.x > sys.leftX + g * 2.5).sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
    const xStart = Math.max(0, Math.round(sys.leftX + Math.max(2, g * 0.12)));
    const xEnd = Math.min(width - 1, firstBar - 2, Math.round(sys.leftX + g * 5.8));
    const y0 = Math.max(0, Math.floor(geom.topY - g * 1.9));
    const y1 = Math.min(height - 1, Math.ceil(geom.bottomY + g * 1.9));
    const rawComps = extractHeaderComponents2D(
      noStaff,
      width,
      height,
      xStart,
      xEnd,
      y0,
      y1,
      Math.max(4, Math.round(g * 0.25))
    );
    const coreTop = geom.lines[0] - g * 0.18;
    const coreBot = geom.lines[4] + g * 0.18;
    const validComps = rawComps.filter((c) => {
      const cw = c.maxX - c.minX + 1;
      const ch = c.maxY - c.minY + 1;
      if (c.maxY < coreTop || c.minY > coreBot) return false;
      if (c.minX <= sys.leftX + 3 && cw <= Math.max(3, Math.round(g * 0.22)) && ch >= g * 3.2) {
        return false;
      }
      if (c.minY < geom.lines[0] - g * 1.15 && c.maxY > geom.lines[4] + g * 1.15 && cw <= g * 0.6) {
        return false;
      }
      const overlapCore = Math.max(0, Math.min(c.maxY, geom.lines[4]) - Math.max(c.minY, geom.lines[0]));
      if (c.minX <= xStart + 2 && overlapCore < ch * 0.35 && (c.maxY > geom.lines[4] + g * 0.45 || c.minY < geom.lines[0] - g * 0.45)) {
        return false;
      }
      return true;
    });
    const anchor = validComps.find((c) => {
      if (c.minX > sys.leftX + g * 4.2) return false;
      const overlapCore = Math.max(0, Math.min(c.maxY, geom.lines[4]) - Math.max(c.minY, geom.lines[0]));
      return overlapCore >= g * 0.9 || c.area >= Math.max(12, Math.round(g * 1.2));
    });
    let detectedClef = "treble";
    let x = Math.round(sys.leftX + g * 0.9);
    let yTop = Math.round(geom.topY - g * 0.7);
    let yBottom = Math.round(geom.bottomY + g * 0.7);
    let clefWidth = Math.round(g * 2.1);
    if (anchor) {
      let grpMinX = anchor.minX;
      let grpMaxX = anchor.maxX;
      let grpMinY = anchor.minY;
      let grpMaxY = anchor.maxY;
      const anchorIdx = validComps.indexOf(anchor);
      const maxClefWidth = g * 2.95;
      const anchorH = anchor.maxY - anchor.minY + 1;
      const anchorW = anchor.maxX - anchor.minX + 1;
      let looksLikeCClefLeft = anchorH >= g * 3 && anchorW <= g * 1.15 && anchor.minY >= geom.lines[0] - g * 0.38 && anchor.maxY <= geom.lines[4] + g * 0.38;
      for (let i = 0; i < validComps.length; i++) {
        if (i === anchorIdx) continue;
        const c = validComps[i];
        const cw = c.maxX - c.minX + 1;
        const ch = c.maxY - c.minY + 1;
        const cy = (c.minY + c.maxY) / 2;
        if (c.maxX < grpMinX - g * 0.35) continue;
        const nextMaxX = Math.max(grpMaxX, c.maxX);
        const nextMinX = Math.min(grpMinX, c.minX);
        if (nextMaxX - nextMinX + 1 > maxClefWidth) continue;
        const gapX = c.minX - grpMaxX;
        const grpW = grpMaxX - grpMinX + 1;
        const grpH = grpMaxY - grpMinY + 1;
        const overlapsX = c.minX <= grpMaxX + 2 && c.maxX >= grpMinX - 2;
        let shouldMerge = false;
        if (overlapsX && c.minY >= geom.lines[0] - g * 1.85 && c.maxY <= geom.lines[4] + g * 1.85) {
          shouldMerge = true;
        } else if (cw <= g * 0.72 && ch <= g * 0.72 && gapX >= -2 && gapX <= g * 0.85 && cy >= geom.lines[0] - g * 0.08 && cy <= geom.lines[2] + g * 0.25 && grpMaxY <= geom.lines[3] + g * 0.85) {
          shouldMerge = true;
        } else if (looksLikeCClefLeft && gapX >= -2 && gapX <= g * 0.88 && c.minY >= geom.lines[0] - g * 0.4 && c.maxY <= geom.lines[4] + g * 0.4) {
          const alreadyHasFullCClef = grpW >= g * 1.55 && grpH >= g * 3.2;
          if (!alreadyHasFullCClef || (overlapsX || gapX <= g * 0.35)) {
            shouldMerge = true;
          }
        } else if (gapX >= -2 && gapX <= g * 0.48 && grpW < g * 1.9 && c.minY >= geom.lines[0] - g * 0.55 && c.maxY <= geom.lines[4] + g * 0.55) {
          shouldMerge = true;
        }
        if (shouldMerge) {
          grpMinX = nextMinX;
          grpMaxX = nextMaxX;
          grpMinY = Math.min(grpMinY, c.minY);
          grpMaxY = Math.max(grpMaxY, c.maxY);
          if (!looksLikeCClefLeft && grpMaxX - grpMinX + 1 <= g * 1.25 && grpMaxY - grpMinY + 1 >= g * 3 && grpMinY >= geom.lines[0] - g * 0.38 && grpMaxY <= geom.lines[4] + g * 0.38) {
            looksLikeCClefLeft = true;
          }
        }
      }
      const trimmed = trimNonStaffInkBox(
        noStaff,
        width,
        height,
        grpMinX,
        Math.max(Math.floor(geom.lines[0] - g * 1.75), grpMinY),
        grpMaxX,
        Math.min(Math.ceil(geom.lines[4] + g * 1.75), grpMaxY)
      );
      const bx0 = trimmed ? trimmed.x0 : grpMinX;
      const bx1 = trimmed ? trimmed.x1 : grpMaxX;
      const by0 = trimmed ? trimmed.y0 : grpMinY;
      const by1 = trimmed ? trimmed.y1 : grpMaxY;
      detectedClef = classifyClefGroup(noStaff, width, height, geom, bx0, bx1, by0, by1);
      x = Math.round((bx0 + bx1) / 2);
      clefWidth = Math.max(Math.round(g * 1.6), Math.round(bx1 - bx0 + 1));
      if (detectedClef === "alto") {
        yTop = Math.min(by0, Math.round(geom.lines[0]));
        yBottom = Math.max(by1, Math.round(geom.lines[4]));
      } else if (detectedClef === "bass") {
        yTop = Math.min(by0, Math.round(geom.lines[0]));
        yBottom = Math.min(
          Math.max(by1, Math.round(geom.lines[3] + g * 0.2)),
          Math.round(geom.lines[4] + g * 0.2)
        );
      } else {
        yTop = by0;
        yBottom = by1;
      }
    }
    clefs.push({
      systemId: sys.id,
      clef: detectedClef,
      x,
      yTop,
      yBottom,
      width: clefWidth
    });
  }
  return clefs;
}
function extractHeaderComponents2D(noStaff, width, height, x0, x1, y0, y1, minArea) {
  const xs = Math.max(0, Math.floor(x0));
  const xe = Math.min(width - 1, Math.ceil(x1));
  const ys = Math.max(0, Math.floor(y0));
  const ye = Math.min(height - 1, Math.ceil(y1));
  const roiW = xe - xs + 1;
  const roiH = ye - ys + 1;
  if (roiW <= 1 || roiH <= 1) return [];
  const visited = new Uint8Array(roiW * roiH);
  const qx = new Int32Array(roiW * roiH);
  const qy = new Int32Array(roiW * roiH);
  const comps = [];
  for (let y = ys; y <= ye; y++) {
    for (let x = xs; x <= xe; x++) {
      const lx = x - xs;
      const ly = y - ys;
      const vIdx = ly * roiW + lx;
      if (visited[vIdx] || noStaff[y * width + x] !== 1) continue;
      let head = 0;
      let tail = 0;
      qx[tail] = x;
      qy[tail] = y;
      tail++;
      visited[vIdx] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;
      while (head < tail) {
        const cx = qx[head];
        const cy = qy[head];
        head++;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < ys || ny > ye) continue;
          const nly = ny - ys;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < xs || nx > xe) continue;
            const nlx = nx - xs;
            const nvIdx = nly * roiW + nlx;
            if (visited[nvIdx] || noStaff[ny * width + nx] !== 1) continue;
            visited[nvIdx] = 1;
            qx[tail] = nx;
            qy[tail] = ny;
            tail++;
          }
        }
      }
      if (area >= minArea) {
        comps.push({ minX, maxX, minY, maxY, area });
      }
    }
  }
  comps.sort((a, b) => a.minX - b.minX || a.minY - b.minY);
  return comps;
}
function detectGuidedKeySignatures(session, systems, barlines, clefs = []) {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  let keyFifths = 0;
  const keyBoxes = [];
  systems.forEach((sys, sysIdx) => {
    const geom = getSystemGeometryAtX(sys, sys.leftX);
    const g = geom.lineGap;
    const firstBar = barlines.filter((b) => b.systemId === sys.id && b.x > sys.leftX + g * 3).sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
    const sysClef = clefs.find((c) => c.systemId === sys.id);
    const clusters = findHeaderClusters2(noStaff, width, height, sys, firstBar);
    const clefCluster = sysClef ? clusters.find((c) => sysClef.x >= c.minX - g * 0.4 && sysClef.x <= c.maxX + g * 0.4) : clusters[0];
    const scanX0 = sysClef ? Math.max(
      Math.round(sys.leftX + g * 1.6),
      Math.round(
        sysClef.width ? sysClef.x + sysClef.width / 2 + 2 : clefCluster ? Math.min(sysClef.x + g * 1.5, clefCluster.maxX + 2) : sysClef.x + g * 1.15
      )
    ) : Math.round(
      clefCluster && clefCluster.minX <= sys.leftX + g * 4.5 ? clefCluster.maxX + 2 : sys.leftX + g * 2.4
    );
    const scanX1 = Math.min(firstBar - 2, Math.round(sys.leftX + g * 14.5));
    const roiY0 = Math.max(0, Math.floor(geom.topY - g * 1.5));
    const roiY1 = Math.min(height - 1, Math.ceil(geom.bottomY + g * 1.5));
    const rawComps = extractHeaderComponents2D(
      noStaff,
      width,
      height,
      scanX0,
      scanX1,
      roiY0,
      roiY1,
      Math.max(5, Math.round(g * 0.45))
    );
    const mergedComps = [];
    const consumed = new Uint8Array(rawComps.length);
    for (let i = 0; i < rawComps.length; i++) {
      if (consumed[i]) continue;
      let cur = { ...rawComps[i] };
      consumed[i] = 1;
      const curH = cur.maxY - cur.minY + 1;
      const curW = cur.maxX - cur.minX + 1;
      const curCy = (cur.minY + cur.maxY) / 2;
      if (curW <= g * 0.65 && curH >= g * 0.85 && curH <= g * 2.8) {
        for (let j = i + 1; j < rawComps.length; j++) {
          if (consumed[j]) continue;
          const nxt = rawComps[j];
          if (nxt.minX - cur.maxX > g * 0.62) break;
          const nxtH = nxt.maxY - nxt.minY + 1;
          const nxtW = nxt.maxX - nxt.minX + 1;
          const nxtCy = (nxt.minY + nxt.maxY) / 2;
          const isSmallBridge = nxtW <= g * 0.65 && nxtH <= g * 0.8 && nxt.minY >= cur.minY - g * 0.25 && nxt.maxY <= cur.maxY + g * 0.25;
          const isMateStem = nxtW <= g * 0.42 && nxtH >= g * 0.85 && nxtH <= g * 2.8 && Math.abs(nxtCy - curCy) <= g * 0.35 && nxt.maxX - cur.minX <= g * 1.25;
          if (isSmallBridge || isMateStem) {
            cur = {
              minX: Math.min(cur.minX, nxt.minX),
              maxX: Math.max(cur.maxX, nxt.maxX),
              minY: Math.min(cur.minY, nxt.minY),
              maxY: Math.max(cur.maxY, nxt.maxY),
              area: cur.area + nxt.area
            };
            consumed[j] = 1;
            if (isMateStem) break;
          }
        }
      }
      mergedComps.push(cur);
    }
    const isLikelyTimeSigAt = (idx) => {
      const c = mergedComps[idx];
      const w = c.maxX - c.minX + 1;
      const h = c.maxY - c.minY + 1;
      if (h >= g * 2.95 && w >= g * 0.5 && w <= g * 2.4 && c.minY <= geom.lines[0] + g * 0.6 && c.maxY >= geom.lines[4] - g * 0.6) {
        return true;
      }
      const cMidX = (c.minX + c.maxX) / 2;
      if (h >= g * 1 && h <= g * 2.3 && w >= g * 0.45 && w <= g * 2.2) {
        for (let k = 0; k < mergedComps.length; k++) {
          if (k === idx) continue;
          const other = mergedComps[k];
          const oMidX = (other.minX + other.maxX) / 2;
          const oH = other.maxY - other.minY + 1;
          const oW = other.maxX - other.minX + 1;
          if (Math.abs(cMidX - oMidX) <= g * 0.65 && oH >= g * 1 && oH <= g * 2.3 && oW >= g * 0.45 && oW <= g * 2.2) {
            const topY = Math.min(c.minY, other.minY);
            const botY = Math.max(c.maxY, other.maxY);
            const vertGap = Math.max(other.minY - c.maxY, c.minY - other.maxY);
            if (vertGap >= -2 && vertGap <= g * 1.2 && botY - topY >= g * 2.9 && topY <= geom.lines[0] + g * 0.6 && botY >= geom.lines[4] - g * 0.6) {
              return true;
            }
          }
        }
      }
      return false;
    };
    let keyStart = Math.round(
      sysClef ? Math.max(
        sys.leftX + g * 2.2,
        sysClef.x + (sysClef.width ? sysClef.width / 2 + 2 : g * 1.25)
      ) : sys.leftX + g * 2.6
    );
    let keyEnd = keyStart;
    let sharpCount = 0;
    let flatCount = 0;
    let foundAnyAcc = false;
    for (let i = 0; i < mergedComps.length; i++) {
      if (sharpCount + flatCount >= 7) break;
      const c = mergedComps[i];
      if (foundAnyAcc && c.minX - keyEnd > g * 2.4) break;
      if (isLikelyTimeSigAt(i)) break;
      const w = c.maxX - c.minX + 1;
      const h = c.maxY - c.minY + 1;
      if (h < g * 0.85 || c.area < Math.max(8, Math.round(g * 0.8))) {
        continue;
      }
      if (w >= Math.max(2, g * 0.2) && w <= g * 1.45 && h >= g * 0.95 && h <= g * 2.85) {
        if (!foundAnyAcc) {
          keyStart = c.minX - 2;
          foundAnyAcc = true;
        }
        keyEnd = Math.max(keyEnd, c.maxX + 2);
        const upper = countRegionInk2(noStaff, width, height, c.minX, c.minY, c.maxX, (c.minY + c.maxY) / 2);
        const lower = countRegionInk2(noStaff, width, height, c.minX, (c.minY + c.maxY) / 2, c.maxX, c.maxY);
        const uR = upper.total > 0 ? upper.ink / upper.total : 0;
        const lR = lower.total > 0 ? lower.ink / lower.total : 0;
        if (lR > uR * 1.38) flatCount++;
        else sharpCount++;
      } else if (w > g * 1.45 && w <= g * 3.1 && h >= g * 1 && h <= g * 3) {
        const countEst = Math.max(2, Math.min(7 - (sharpCount + flatCount), Math.round(w / (g * 0.85))));
        if (!foundAnyAcc) {
          keyStart = c.minX - 2;
          foundAnyAcc = true;
        }
        keyEnd = Math.max(keyEnd, c.maxX + 2);
        const upper = countRegionInk2(noStaff, width, height, c.minX, c.minY, c.maxX, (c.minY + c.maxY) / 2);
        const lower = countRegionInk2(noStaff, width, height, c.minX, (c.minY + c.maxY) / 2, c.maxX, c.maxY);
        const uR = upper.total > 0 ? upper.ink / upper.total : 0;
        const lR = lower.total > 0 ? lower.ink / lower.total : 0;
        if (lR > uR * 1.38) flatCount += countEst;
        else sharpCount += countEst;
      } else if (foundAnyAcc) {
        break;
      }
    }
    let sysFifths = 0;
    if (sharpCount > 0 && flatCount === 0) sysFifths = Math.min(7, sharpCount);
    else if (flatCount > 0 && sharpCount === 0) sysFifths = -Math.min(7, flatCount);
    else if (sharpCount > flatCount) sysFifths = Math.min(7, sharpCount);
    else if (flatCount > sharpCount) sysFifths = -Math.min(7, flatCount);
    if (sysIdx === 0) {
      keyFifths = sysFifths;
    }
    const minSpan = sysFifths === 0 ? Math.round(g * 1.2) : Math.round(Math.max(g * 1.3, Math.abs(sysFifths) * g * 0.85 + g * 0.35));
    keyBoxes.push({
      systemId: sys.id,
      fifths: sysFifths,
      x: keyStart,
      endX: Math.min(firstBar - 2, Math.max(keyStart + minSpan, keyEnd)),
      yTop: Math.round(geom.topY - g * 0.5),
      yBottom: Math.round(geom.bottomY + g * 0.5)
    });
  });
  return { keyFifths, keyBoxes };
}
function detectGuidedLocalAccidentals(session, systems, barlines, noteheads, clefs, keyFifths, keyBoxes, timeSignature, timeSignatures) {
  const { bin, width, height } = session;
  const rawNoStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  const noStaff = maskConfirmedHeaderRegions(
    rawNoStaff,
    width,
    height,
    systems,
    barlines,
    clefs,
    keyBoxes,
    timeSignature,
    timeSignatures
  );
  const withAccidentals = noteheads.map((nh) => {
    const sys = systems.find((s) => s.id === nh.systemId);
    if (!sys) return nh;
    const g = getSystemGeometryAtX(sys, nh.x).lineGap;
    const accBox = countRegionInk2(
      noStaff,
      width,
      height,
      nh.x - g * 1.65,
      nh.y - g * 0.9,
      nh.x - g * 0.72,
      nh.y + g * 0.9
    );
    const ratio = accBox.total > 0 ? accBox.ink / accBox.total : 0;
    let localAccidental = "none";
    if (ratio >= 0.17 && accBox.ink >= 9) {
      const upper = countRegionInk2(noStaff, width, height, nh.x - g * 1.6, nh.y - g * 0.85, nh.x - g * 0.75, nh.y);
      const lower = countRegionInk2(noStaff, width, height, nh.x - g * 1.6, nh.y, nh.x - g * 0.75, nh.y + g * 0.85);
      const uR = upper.total > 0 ? upper.ink / upper.total : 0;
      const lR = lower.total > 0 ? lower.ink / lower.total : 0;
      if (lR > uR * 1.5) localAccidental = "flat";
      else if (ratio < 0.27) localAccidental = "natural";
      else localAccidental = "sharp";
    }
    return { ...nh, localAccidental };
  });
  return recomputeGuidedNoteheads(withAccidentals, systems, clefs, keyFifths, keyBoxes);
}
function trimNonStaffInkBox(noStaff, width, height, bx0, by0, bx1, by1) {
  const xs = Math.max(0, Math.floor(bx0));
  const xe = Math.min(width - 1, Math.ceil(bx1));
  const ys = Math.max(0, Math.floor(by0));
  const ye = Math.min(height - 1, Math.ceil(by1));
  if (xe < xs || ye < ys) return null;
  let x0 = xe + 1;
  let x1 = xs - 1;
  let y0 = ye + 1;
  let y1 = ys - 1;
  let ink = 0;
  for (let y = ys; y <= ye; y++) {
    const off = y * width;
    for (let x = xs; x <= xe; x++) {
      if (noStaff[off + x] === 1) {
        ink++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (ink < 6 || x1 < x0 || y1 < y0) return null;
  return { x0, y0, x1, y1, ink };
}
function classifyTimeSigDigit(noStaff, width, height, box, role) {
  const W = Math.max(1, box.x1 - box.x0 + 1);
  const H = Math.max(1, box.y1 - box.y0 + 1);
  const density = (nx0, ny0, nx1, ny1) => {
    const sx = Math.max(box.x0, Math.min(box.x1, Math.floor(box.x0 + nx0 * (W - 1))));
    const ex = Math.max(sx, Math.min(box.x1, Math.ceil(box.x0 + nx1 * (W - 1))));
    const sy = Math.max(box.y0, Math.min(box.y1, Math.floor(box.y0 + ny0 * (H - 1))));
    const ey = Math.max(sy, Math.min(box.y1, Math.ceil(box.y0 + ny1 * (H - 1))));
    let total = 0;
    let ink = 0;
    for (let y = sy; y <= ey; y++) {
      const off = y * width;
      for (let x = sx; x <= ex; x++) {
        total++;
        if (noStaff[off + x] === 1) ink++;
      }
    }
    return total > 0 ? ink / total : 0;
  };
  const maxRowInk = (ny0, ny1, nx0, nx1) => {
    const sx = Math.max(box.x0, Math.min(box.x1, Math.floor(box.x0 + nx0 * (W - 1))));
    const ex = Math.max(sx, Math.min(box.x1, Math.ceil(box.x0 + nx1 * (W - 1))));
    const sy = Math.max(box.y0, Math.min(box.y1, Math.floor(box.y0 + ny0 * (H - 1))));
    const ey = Math.max(sy, Math.min(box.y1, Math.ceil(box.y0 + ny1 * (H - 1))));
    const span = Math.max(1, ex - sx + 1);
    let best = 0;
    for (let y = sy; y <= ey; y++) {
      const off = y * width;
      let ink = 0;
      for (let x = sx; x <= ex; x++) {
        if (noStaff[off + x] === 1) ink++;
      }
      const r = ink / span;
      if (r > best) best = r;
    }
    return best;
  };
  const maxColVertSpan = (nx0, nx1) => {
    const sx = Math.max(box.x0, Math.min(box.x1, Math.floor(box.x0 + nx0 * (W - 1))));
    const ex = Math.max(sx, Math.min(box.x1, Math.ceil(box.x0 + nx1 * (W - 1))));
    let bestRun = 0;
    for (let x = sx; x <= ex; x++) {
      let run = 0;
      let gap = 0;
      for (let y = box.y0; y <= box.y1; y++) {
        if (noStaff[y * width + x] === 1) {
          run += 1 + gap;
          gap = 0;
          if (run > bestRun) bestRun = run;
        } else if (run > 0 && gap < 2) {
          gap++;
        } else {
          run = 0;
          gap = 0;
        }
      }
    }
    return bestRun / H;
  };
  const topLeft = density(0, 0.02, 0.38, 0.28);
  const midLeftWaist = density(0, 0.32, 0.34, 0.62);
  const midLeftCross = density(0, 0.48, 0.42, 0.76);
  const midLeftFull = density(0, 0.24, 0.38, 0.76);
  const botLeft = density(0, 0.78, 0.38, 0.98);
  const botFull = density(0.04, 0.8, 0.96, 0.98);
  const topRight = density(0.55, 0.05, 0.96, 0.4);
  const midRight = density(0.55, 0.48, 0.96, 0.76);
  const lowerMidRight = density(0.62, 0.56, 0.98, 0.82);
  const botRight = density(0.55, 0.62, 0.96, 0.96);
  const crossbarSpan = maxRowInk(0.5, 0.78, 0.04, 0.94);
  const rightStemSpan = maxColVertSpan(0.42, 0.88);
  const score4 = (botLeft < 0.14 ? 3.2 : botLeft < 0.22 ? 1.4 : -3.2) + (topLeft < 0.24 ? 2 : -1) + (crossbarSpan >= 0.62 ? 2.6 : crossbarSpan >= 0.48 ? 1.2 : -1.2) + (midLeftCross > botLeft * 1.7 + 0.06 ? 2.2 : 0) + (rightStemSpan >= 0.7 ? 2 : 0);
  const score2 = (botFull >= 0.42 && botLeft >= 0.28 ? 3 : -2.6) + (topLeft >= 0.15 && midRight < 0.24 ? 2 : 0) + (lowerMidRight < 0.2 ? 1.8 : lowerMidRight >= 0.3 ? -2.6 : 0) + (botLeft > botRight + 0.16 ? 1.4 : 0) + (crossbarSpan >= 0.68 && botLeft < 0.18 ? -2 : 0);
  if (role === "denominator") {
    const topCenter = density(0.32, 0.15, 0.68, 0.36);
    const botCenter = density(0.32, 0.62, 0.68, 0.84);
    const score8 = (topLeft >= 0.2 && topRight >= 0.2 && botLeft >= 0.2 && botRight >= 0.2 ? 3.2 : -1.5) + (topCenter < 0.36 && botCenter < 0.36 ? 1.6 : 0) + (botLeft < 0.14 ? -3 : 0);
    const cands2 = [
      { digit: 4, score: score4 },
      { digit: 2, score: score2 },
      { digit: 8, score: score8 }
    ].sort((a, b) => b.score - a.score);
    return { digit: cands2[0].digit, margin: cands2[0].score - cands2[1].score };
  }
  const score3 = (topLeft >= 0.14 && botLeft >= 0.14 ? 2.4 : 0) + (midLeftWaist < Math.min(topLeft, botLeft) * 0.82 ? 2.4 : -0.8) + (topRight >= 0.2 && botRight >= 0.2 ? 1.8 : 0) + (lowerMidRight >= 0.28 ? 2.2 : 0) + (botLeft >= 0.16 && crossbarSpan < 0.56 ? 1.4 : 0) + (botLeft < 0.12 && midLeftCross > 0.18 ? -3.2 : 0);
  const score6 = (midLeftFull >= 0.26 && botLeft >= 0.22 && botRight >= 0.22 && topRight < 0.28 ? 3.4 : -1.5) + (crossbarSpan >= 0.62 && botLeft < 0.16 ? -3 : 0);
  const cands = [
    { digit: 4, score: score4 },
    { digit: 3, score: score3 },
    { digit: 2, score: score2 },
    { digit: 6, score: score6 }
  ].sort((a, b) => b.score - a.score);
  return { digit: cands[0].digit, margin: cands[0].score - cands[1].score };
}
function computeSystemBeatSumEstimate(sys, barlines, noteheads, rests) {
  const g = getSystemGeometryAtX(sys, sys.leftX).lineGap;
  const sysBars = barlines.filter((b) => b.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sysNotes = noteheads.filter((n) => n.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sysRests = rests.filter((r) => r.systemId === sys.id).sort((a, b) => a.x - b.x);
  const sums = [];
  let prevX = sys.leftX;
  for (const bar of sysBars) {
    if (bar.x - prevX < g * 2) {
      prevX = bar.x;
      continue;
    }
    const inBarNotes = sysNotes.filter((n) => n.x >= prevX && n.x <= bar.x);
    const inBarRests = sysRests.filter((r) => r.x >= prevX && r.x <= bar.x);
    if (inBarNotes.length > 0 || inBarRests.length > 0) {
      const sum = inBarNotes.reduce((acc, n) => acc + n.durationBeats, 0) + inBarRests.reduce((acc, r) => acc + r.durationBeats, 0);
      sums.push(sum);
    }
    prevX = bar.x;
  }
  if (sums.length < 2) return null;
  const sorted = [...sums].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (Math.abs(median - 3) <= 0.25) return { beats: 3, beatType: 4 };
  if (Math.abs(median - 2) <= 0.25) return { beats: 2, beatType: 4 };
  if (Math.abs(median - 4) <= 0.25) return { beats: 4, beatType: 4 };
  if (Math.abs(median - 1.5) <= 0.2) return { beats: 3, beatType: 8 };
  return null;
}
function detectGuidedStep10TimeSignature(session, systems, barlines, noteheads, rests, keyBoxes, clefs = []) {
  const { bin, width, height } = session;
  const noStaff = removeStaffLinesForGuidedSystems(bin, width, height, systems);
  if (systems.length === 0) {
    const fallback = {
      beats: 4,
      beatType: 4,
      x: 60,
      yTop: 40,
      yBottom: 100,
      detectedBy: "rhythm-fallback"
    };
    return { timeSignature: fallback, timeSignatures: [] };
  }
  const orderedSystems = [...systems].sort((a, b) => {
    const aa = a.accoladeIndex ?? 0;
    const ab = b.accoladeIndex ?? 0;
    if (aa !== ab) return aa - ab;
    const ta = a.trackIndex ?? 0;
    const tb = b.trackIndex ?? 0;
    if (ta !== tb) return ta - tb;
    return a.leftTopY - b.leftTopY;
  });
  const detectedBySysId = /* @__PURE__ */ new Map();
  let activeMeter = { beats: 4, beatType: 4 };
  orderedSystems.forEach((sys, orderedIdx) => {
    const geom = getSystemGeometryAtX(sys, sys.leftX);
    const g = geom.lineGap;
    const firstBar = barlines.filter((b) => b.systemId === sys.id && b.x > sys.leftX + g * 3).sort((a, b) => a.x - b.x)[0]?.x ?? sys.rightX;
    const sysClef = clefs.find((c) => c.systemId === sys.id);
    const sysKeyBox = keyBoxes.find((k) => k.systemId === sys.id);
    const clusters = findHeaderClusters2(noStaff, width, height, sys, firstBar);
    const clefCluster = sysClef ? clusters.find((c) => sysClef.x >= c.minX - g * 0.5 && sysClef.x <= c.maxX + g * 0.5) : void 0;
    const keyEnd = sysKeyBox && (sysKeyBox.fifths ?? 0) !== 0 ? sysKeyBox.endX - 1 : sysClef ? sysClef.width ? sysClef.x + sysClef.width / 2 + 2 : clefCluster ? Math.min(sysClef.x + g * 1.5, clefCluster.maxX + 2) : sysClef.x + g * 1.15 : sys.leftX + g * 2.2;
    const scanX0 = Math.round(keyEnd);
    const scanX1 = Math.min(firstBar - 2, Math.round(keyEnd + g * 5.2));
    const roiY0 = Math.max(0, Math.floor(geom.topY - g * 0.85));
    const roiY1 = Math.min(height - 1, Math.ceil(geom.bottomY + g * 0.85));
    const comps = extractHeaderComponents2D(
      noStaff,
      width,
      height,
      scanX0,
      scanX1,
      roiY0,
      roiY1,
      Math.max(7, Math.round(g * 0.55))
    );
    const groups = [];
    for (const comp of comps) {
      const w = comp.maxX - comp.minX + 1;
      const h = comp.maxY - comp.minY + 1;
      if (w < 3 && h < 3) continue;
      if (comp.maxY < geom.topY - g * 0.45 || comp.minY > geom.bottomY + g * 0.45) continue;
      const compMidX = (comp.minX + comp.maxX) / 2;
      const match = groups.find((grp) => {
        const gMinX = Math.min(...grp.map((item) => item.minX));
        const gMaxX = Math.max(...grp.map((item) => item.maxX));
        const gMidX = (gMinX + gMaxX) / 2;
        const overlapsX = Math.min(gMaxX, comp.maxX) >= Math.max(gMinX, comp.minX) - Math.max(2, g * 0.25);
        return overlapsX || Math.abs(gMidX - compMidX) <= g * 0.65;
      });
      if (match) {
        match.push(comp);
      } else {
        groups.push([comp]);
      }
    }
    let headerCandidate = null;
    for (const grp of groups) {
      const minX = Math.min(...grp.map((c) => c.minX));
      const maxX = Math.max(...grp.map((c) => c.maxX));
      const minY = Math.min(...grp.map((c) => c.minY));
      const maxY = Math.max(...grp.map((c) => c.maxY));
      const totalW = maxX - minX + 1;
      const totalH = maxY - minY + 1;
      const localGeom = getSystemGeometryAtX(sys, (minX + maxX) / 2);
      const lg = localGeom.lineGap;
      if (totalH >= lg * 2.65 && totalH <= lg * 4.85 && totalW >= lg * 0.55 && totalW <= lg * 2.8) {
        const topBox = trimNonStaffInkBox(
          noStaff,
          width,
          height,
          minX,
          localGeom.lines[0] - lg * 0.45,
          maxX,
          localGeom.lines[2] - 1
        );
        const botBox = trimNonStaffInkBox(
          noStaff,
          width,
          height,
          minX,
          localGeom.lines[2] + 1,
          maxX,
          localGeom.lines[4] + lg * 0.45
        );
        if (topBox && botBox) {
          const uH = topBox.y1 - topBox.y0 + 1;
          const uW = topBox.x1 - topBox.x0 + 1;
          const lH = botBox.y1 - botBox.y0 + 1;
          const lW = botBox.x1 - botBox.x0 + 1;
          const midBand = countRegionInk2(
            noStaff,
            width,
            height,
            minX,
            localGeom.lines[2] - 2,
            maxX,
            localGeom.lines[2] + 2
          );
          const midR = midBand.total > 0 ? midBand.ink / midBand.total : 1;
          const topR = topBox.ink / Math.max(1, uW * uH);
          const botR = botBox.ink / Math.max(1, lW * lH);
          if (uH >= lg * 1.12 && lH >= lg * 1.12 && uW >= lg * 0.42 && lW >= lg * 0.42 && topR >= 0.14 && botR >= 0.14 && topR <= 0.78 && botR <= 0.78 && (midR < Math.min(topR, botR) * 0.78 || uH <= lg * 2.25 && lH <= lg * 2.25)) {
            const numRes = classifyTimeSigDigit(noStaff, width, height, topBox, "numerator");
            const denRes = classifyTimeSigDigit(noStaff, width, height, botBox, "denominator");
            headerCandidate = {
              ts: {
                systemId: sys.id,
                beats: numRes.digit,
                beatType: denRes.digit,
                x: Math.round((minX + maxX) / 2),
                yTop: Math.round(localGeom.topY),
                yBottom: Math.round(localGeom.bottomY),
                detectedBy: "header-cv"
              },
              margin: numRes.margin
            };
            break;
          }
        }
      }
      if (grp.length === 1 && totalH >= lg * 1.55 && totalH <= lg * 3.25 && totalW >= lg * 0.72 && totalW <= lg * 2.4 && minY >= localGeom.lines[0] - lg * 0.25 && maxY <= localGeom.lines[4] + lg * 0.25) {
        const cBox = trimNonStaffInkBox(noStaff, width, height, minX, minY, maxX, maxY);
        if (cBox) {
          const cw = cBox.x1 - cBox.x0 + 1;
          const ch = cBox.y1 - cBox.y0 + 1;
          const leftArc = countRegionInk2(
            noStaff,
            width,
            height,
            cBox.x0,
            cBox.y0 + ch * 0.15,
            cBox.x0 + cw * 0.45,
            cBox.y0 + ch * 0.85
          );
          const midRightGap = countRegionInk2(
            noStaff,
            width,
            height,
            cBox.x0 + cw * 0.56,
            cBox.y0 + ch * 0.34,
            cBox.x1,
            cBox.y0 + ch * 0.66
          );
          const topRight = countRegionInk2(
            noStaff,
            width,
            height,
            cBox.x0 + cw * 0.5,
            cBox.y0,
            cBox.x1,
            cBox.y0 + ch * 0.32
          );
          const botRight = countRegionInk2(
            noStaff,
            width,
            height,
            cBox.x0 + cw * 0.5,
            cBox.y0 + ch * 0.68,
            cBox.x1,
            cBox.y1
          );
          const leftR = leftArc.total > 0 ? leftArc.ink / leftArc.total : 0;
          const midRightR = midRightGap.total > 0 ? midRightGap.ink / midRightGap.total : 1;
          const trR = topRight.total > 0 ? topRight.ink / topRight.total : 0;
          const brR = botRight.total > 0 ? botRight.ink / botRight.total : 0;
          if (leftR >= 0.26 && midRightR <= 0.15 && (trR >= 0.14 || brR >= 0.14)) {
            let hasCutBar = false;
            for (let cx = Math.floor(cBox.x0 + cw * 0.36); cx <= Math.ceil(cBox.x0 + cw * 0.64); cx++) {
              let colInk = 0;
              for (let cy = cBox.y0; cy <= cBox.y1; cy++) {
                if (noStaff[cy * width + cx] === 1) colInk++;
              }
              if (colInk / ch >= 0.82) {
                hasCutBar = true;
                break;
              }
            }
            headerCandidate = {
              ts: {
                systemId: sys.id,
                beats: hasCutBar ? 2 : 4,
                beatType: hasCutBar ? 2 : 4,
                x: Math.round((minX + maxX) / 2),
                yTop: Math.round(localGeom.topY),
                yBottom: Math.round(localGeom.bottomY),
                detectedBy: "header-cv"
              },
              margin: 3
            };
            break;
          }
        }
      }
    }
    const beatSumBest = computeSystemBeatSumEstimate(sys, barlines, noteheads, rests);
    if (headerCandidate) {
      let resolvedTs = headerCandidate.ts;
      if (beatSumBest && headerCandidate.margin < 1 && beatSumBest.beats !== resolvedTs.beats) {
        resolvedTs = {
          ...resolvedTs,
          beats: beatSumBest.beats,
          beatType: beatSumBest.beatType
        };
      }
      activeMeter = { beats: resolvedTs.beats, beatType: resolvedTs.beatType };
      detectedBySysId.set(sys.id, resolvedTs);
      return;
    }
    const fallbackX = Math.min(firstBar - 6, Math.round(keyEnd + g * 1.4));
    if (orderedIdx === 0) {
      const firstMeter = beatSumBest ?? { beats: 4, beatType: 4 };
      activeMeter = firstMeter;
      detectedBySysId.set(sys.id, {
        systemId: sys.id,
        beats: firstMeter.beats,
        beatType: firstMeter.beatType,
        x: Math.max(Math.round(sys.leftX + g * 1.5), fallbackX),
        yTop: Math.round(geom.topY),
        yBottom: Math.round(geom.bottomY),
        detectedBy: "rhythm-fallback"
      });
      return;
    }
    const inheritedMeter = beatSumBest ?? activeMeter;
    activeMeter = inheritedMeter;
    detectedBySysId.set(sys.id, {
      systemId: sys.id,
      beats: inheritedMeter.beats,
      beatType: inheritedMeter.beatType,
      x: Math.max(Math.round(sys.leftX + g * 1.5), fallbackX),
      yTop: Math.round(geom.topY),
      yBottom: Math.round(geom.bottomY),
      detectedBy: "inherited"
    });
  });
  const timeSignatures = systems.map((sys) => detectedBySysId.get(sys.id)).filter((ts) => Boolean(ts));
  const primary = timeSignatures.find((ts) => ts.detectedBy === "header-cv") ?? timeSignatures[0] ?? {
    beats: 4,
    beatType: 4,
    x: 60,
    yTop: 40,
    yBottom: 100,
    detectedBy: "rhythm-fallback"
  };
  return {
    timeSignature: { ...primary },
    timeSignatures
  };
}
function initGuidedOmrSession(buffer, mimeType, filename, options) {
  const decoded = decodeImageBuffer2(buffer, mimeType);
  const img = normalizeResolution2(decoded);
  const { bin: rawBin, otsuThreshold, usedAdaptive } = toGrayscaleAndAdaptiveBin2(img);
  const { bin, rgba, angleDeg } = estimateAndCorrectSkewWithRgba(
    rawBin,
    img.rgba,
    img.width,
    img.height
  );
  const normalizedPngDataUrl = options?.skipPreviewDataUrl ? "" : encodeRgbaToPngDataUrl(rgba, img.width, img.height);
  const systems = detectInitialStaffSystems(bin, img.width, img.height);
  const sessionId = crypto.randomUUID();
  const preprocessingInfo = `${img.width}\xD7${img.height} px \xB7 ${usedAdaptive ? "Sauvola-Lokaladaptiv" : `Otsu ${otsuThreshold}/255`}${angleDeg !== 0 ? ` \xB7 Entzerrt ${angleDeg.toFixed(2)}\xB0` : ""}`;
  saveSession({
    sessionId,
    filename,
    width: img.width,
    height: img.height,
    bin,
    normalizedPngDataUrl,
    preprocessingInfo
  });
  return {
    sessionId,
    filename,
    imageWidth: img.width,
    imageHeight: img.height,
    normalizedPngDataUrl,
    preprocessingInfo,
    systems,
    barlines: [],
    noteheads: [],
    beams: [],
    rests: [],
    arcs: [],
    clefs: [],
    keyFifths: 0,
    keyBoxes: [],
    timeSignature: {
      beats: 4,
      beatType: 4,
      x: 60,
      yTop: 40,
      yBottom: 100,
      detectedBy: "rhythm-fallback"
    },
    timeSignatures: []
  };
}
function getOrCreateGuidedCachedSession(params) {
  const existing = params.sessionId ? SESSION_CACHE.get(params.sessionId) : void 0;
  if (existing) return existing;
  if (!params.fileBase64 || !params.mimeType) {
    throw new Error("Lokale Bildsitzung abgelaufen. Bitte Datei erneut laden.");
  }
  const cleanBase64 = params.fileBase64.includes(",") ? params.fileBase64.split(",")[1] : params.fileBase64;
  const init = initGuidedOmrSession(
    Buffer.from(cleanBase64, "base64"),
    params.mimeType,
    params.filename || "Notenblatt"
  );
  return SESSION_CACHE.get(init.sessionId);
}
function runGuidedStepDetection(params) {
  const cached = getOrCreateGuidedCachedSession(params);
  switch (params.targetStep) {
    case 1:
      return {
        sessionId: cached.sessionId,
        systems: detectInitialStaffSystems(cached.bin, cached.width, cached.height)
      };
    case 2:
      return {
        sessionId: cached.sessionId,
        barlines: detectGuidedStep2Barlines(cached, params.systems)
      };
    case 3: {
      const clefs = detectGuidedStep8Clefs(cached, params.systems, params.barlines);
      return {
        sessionId: cached.sessionId,
        clefs,
        ...params.noteheads.length > 0 ? {
          noteheads: recomputeGuidedNoteheads(
            params.noteheads,
            params.systems,
            clefs,
            params.keyFifths,
            params.keyBoxes
          )
        } : {}
      };
    }
    case 4: {
      const keyRes = detectGuidedKeySignatures(
        cached,
        params.systems,
        params.barlines,
        params.clefs
      );
      return {
        sessionId: cached.sessionId,
        keyFifths: keyRes.keyFifths,
        keyBoxes: keyRes.keyBoxes,
        ...params.noteheads.length > 0 ? {
          noteheads: recomputeGuidedNoteheads(
            params.noteheads,
            params.systems,
            params.clefs,
            keyRes.keyFifths,
            keyRes.keyBoxes
          )
        } : {}
      };
    }
    case 5: {
      const tsRes = detectGuidedStep10TimeSignature(
        cached,
        params.systems,
        params.barlines,
        params.noteheads,
        params.rests ?? [],
        params.keyBoxes,
        params.clefs
      );
      return {
        sessionId: cached.sessionId,
        timeSignature: tsRes.timeSignature,
        timeSignatures: tsRes.timeSignatures
      };
    }
    case 6:
      return {
        sessionId: cached.sessionId,
        noteheads: detectGuidedStep3Noteheads(
          cached,
          params.systems,
          params.barlines,
          params.clefs,
          params.keyFifths,
          params.keyBoxes,
          params.timeSignature,
          params.timeSignatures
        )
      };
    case 7: {
      const res = detectGuidedStep4Stems(
        cached,
        params.systems,
        params.noteheads,
        params.barlines,
        params.clefs,
        params.keyBoxes,
        params.timeSignature,
        params.timeSignatures
      );
      return {
        sessionId: cached.sessionId,
        noteheads: res.noteheads,
        beams: res.beams
      };
    }
    case 8: {
      const dotRes = detectGuidedStep5Dots(
        cached,
        params.systems,
        params.noteheads,
        params.barlines,
        params.beams ?? [],
        []
      );
      return {
        sessionId: cached.sessionId,
        noteheads: dotRes.noteheads
      };
    }
    case 9: {
      const detectedRests = detectGuidedStep6Rests(
        cached,
        params.systems,
        params.barlines,
        params.noteheads,
        params.clefs,
        params.keyBoxes,
        params.timeSignature,
        params.timeSignatures
      );
      const restDotRes = detectGuidedStep5Dots(
        cached,
        params.systems,
        params.noteheads,
        params.barlines,
        params.beams ?? [],
        detectedRests
      );
      return {
        sessionId: cached.sessionId,
        rests: restDotRes.rests
      };
    }
    case 10:
      return {
        sessionId: cached.sessionId,
        arcs: detectGuidedStep7Arcs(
          cached,
          params.systems,
          params.barlines,
          params.noteheads,
          params.beams ?? []
        )
      };
    case 11:
      return {
        sessionId: cached.sessionId,
        noteheads: detectGuidedLocalAccidentals(
          cached,
          params.systems,
          params.barlines,
          params.noteheads,
          params.clefs,
          params.keyFifths,
          params.keyBoxes,
          params.timeSignature,
          params.timeSignatures
        )
      };
    case 12:
      return {
        sessionId: cached.sessionId
      };
  }
}

// src/omr/instrumentNameOcr.ts
var import_pngjs3 = __toESM(require_png(), 1);

// src/omr/tessdataResolver.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
var ALLOWED_OCR_LANGUAGES = /* @__PURE__ */ new Set(["deu+eng", "deu", "eng"]);
var DATA_SUBDIRS = ["4.0.0_best_int", "4.0.0"];
function normalizeOcrLanguage(raw) {
  if (typeof raw === "string" && ALLOWED_OCR_LANGUAGES.has(raw)) {
    return raw;
  }
  return "deu+eng";
}
function getBaseSearchDirs(customDir) {
  const dirs = [];
  const pushUnique = (candidate) => {
    if (!candidate || typeof candidate !== "string") return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const resolved = path.resolve(trimmed);
    if (!dirs.includes(resolved)) dirs.push(resolved);
  };
  pushUnique(customDir);
  pushUnique(process.env.SCOREBRIDGE_TESSDATA_DIR);
  if (process.env.SCOREBRIDGE_PLUGIN_DIR) {
    pushUnique(path.join(process.env.SCOREBRIDGE_PLUGIN_DIR, "tessdata"));
  }
  if (process.argv[1]) {
    try {
      pushUnique(path.join(path.dirname(path.resolve(process.argv[1])), "tessdata"));
    } catch {
    }
  }
  pushUnique(path.join(process.cwd(), "tessdata"));
  return dirs;
}
function getModuleRoots() {
  const roots = [];
  const pushUnique = (candidate) => {
    if (!candidate || typeof candidate !== "string") return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    const resolved = path.resolve(trimmed);
    if (!roots.includes(resolved)) roots.push(resolved);
  };
  pushUnique(process.env.SCOREBRIDGE_PLUGIN_DIR);
  if (process.argv[1]) {
    try {
      pushUnique(path.dirname(path.resolve(process.argv[1])));
    } catch {
    }
  }
  pushUnique(process.cwd());
  return roots;
}
function isRegularExistingFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}
function resolveLocalSingleLangFile(lang, customDir) {
  const filename = `${lang}.traineddata.gz`;
  for (const dir of getBaseSearchDirs(customDir)) {
    const direct = path.join(dir, filename);
    if (isRegularExistingFile(direct)) return direct;
    for (const sub of DATA_SUBDIRS) {
      const nested = path.join(dir, sub, filename);
      if (isRegularExistingFile(nested)) return nested;
    }
  }
  const pkgName = lang === "deu" ? "@tesseract.js-data/deu" : "@tesseract.js-data/eng";
  for (const root of getModuleRoots()) {
    for (const sub of DATA_SUBDIRS) {
      const candidate = path.join(root, "node_modules", pkgName, sub, filename);
      if (isRegularExistingFile(candidate)) return candidate;
    }
  }
  return null;
}
function getLocalTessdataAvailability(customDir) {
  const deuPath = resolveLocalSingleLangFile("deu", customDir);
  const engPath = resolveLocalSingleLangFile("eng", customDir);
  return {
    deu: deuPath !== null,
    eng: engPath !== null,
    deuPath,
    engPath
  };
}
function resolveLocalTessdataSetup(requested, customDir) {
  const safeLang = normalizeOcrLanguage(requested);
  if (safeLang === "deu" || safeLang === "eng") {
    const file = resolveLocalSingleLangFile(safeLang, customDir);
    if (!file) {
      console.warn(`[ocr] Lokale ${safeLang}.traineddata.gz nicht gefunden.`);
      return null;
    }
    return { tessLang: safeLang, langPath: path.dirname(file) };
  }
  const deuFile = resolveLocalSingleLangFile("deu", customDir);
  const engFile = resolveLocalSingleLangFile("eng", customDir);
  if (deuFile && engFile) {
    const deuDir = path.dirname(deuFile);
    const engDir = path.dirname(engFile);
    if (deuDir.toLowerCase() === engDir.toLowerCase()) {
      return { tessLang: "deu+eng", langPath: deuDir };
    }
    const combinedDir = path.join(os.tmpdir(), "scorebridge-tessdata-deu-eng");
    fs.mkdirSync(combinedDir, { recursive: true, mode: 448 });
    try {
      fs.chmodSync(combinedDir, 448);
    } catch {
    }
    for (const [name, src] of [
      ["deu.traineddata.gz", deuFile],
      ["eng.traineddata.gz", engFile]
    ]) {
      const dst = path.join(combinedDir, name);
      if (!isRegularExistingFile(dst)) {
        fs.copyFileSync(src, dst);
        try {
          fs.chmodSync(dst, 384);
        } catch {
        }
      }
    }
    return { tessLang: "deu+eng", langPath: combinedDir };
  }
  if (deuFile) {
    console.warn("[ocr] eng.traineddata.gz fehlt lokal \u2014 nutze Fallback deu.");
    return { tessLang: "deu", langPath: path.dirname(deuFile) };
  }
  if (engFile) {
    console.warn("[ocr] deu.traineddata.gz fehlt lokal \u2014 nutze Fallback eng.");
    return { tessLang: "eng", langPath: path.dirname(engFile) };
  }
  console.warn("[ocr] Weder deu.traineddata.gz noch eng.traineddata.gz lokal gefunden.");
  return null;
}

// src/omr/sharedOcrWorker.ts
var DEFAULT_INIT_TIMEOUT_MS = 15e3;
var DEFAULT_SET_PARAMS_TIMEOUT_MS = 5e3;
var DEFAULT_RECOGNIZE_TIMEOUT_MS = 8e3;
var workerCache = /* @__PURE__ */ new Map();
function withOcrTimeout(promise, timeoutMs, label) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return promise;
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`OCR-Zeit\xFCberschreitung (${label}, >${Math.round(timeoutMs)} ms).`));
    }, timeoutMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
function wrapRawWorker(raw, language, markBroken) {
  const lastParams = /* @__PURE__ */ new Map();
  let terminated = false;
  return {
    language,
    async configure(params, timeoutMs = DEFAULT_SET_PARAMS_TIMEOUT_MS) {
      if (terminated) throw new Error("OCR-Worker wurde bereits beendet.");
      const diff = {};
      let hasDiff = false;
      for (const [key, value] of Object.entries(params)) {
        const strVal = String(value);
        if (lastParams.get(key) !== strVal) {
          diff[key] = strVal;
          hasDiff = true;
        }
      }
      if (!hasDiff) return;
      try {
        await withOcrTimeout(raw.setParameters(diff), timeoutMs, "setParameters");
        for (const [key, value] of Object.entries(diff)) {
          lastParams.set(key, value);
        }
      } catch (err) {
        markBroken();
        throw err;
      }
    },
    async recognize(image, options, output, timeoutMs = DEFAULT_RECOGNIZE_TIMEOUT_MS) {
      if (terminated) throw new Error("OCR-Worker wurde bereits beendet.");
      try {
        return await withOcrTimeout(raw.recognize(image, options, output), timeoutMs, "recognize");
      } catch (err) {
        markBroken();
        throw err;
      }
    },
    async terminate() {
      if (terminated) return;
      terminated = true;
      try {
        await withOcrTimeout(raw.terminate(), 2e3, "terminate");
      } catch {
      }
    }
  };
}
async function getSharedOcrWorker(requestedLang = "deu+eng", options = {}) {
  const safeLang = normalizeOcrLanguage(requestedLang);
  const existing = workerCache.get(safeLang);
  if (existing) {
    return existing.promise;
  }
  const logTag = options.logTag ?? "ocr";
  const initTimeoutMs = options.initTimeoutMs ?? DEFAULT_INIT_TIMEOUT_MS;
  const entry = {
    promise: Promise.resolve(null),
    worker: null
  };
  let broken = false;
  const markBroken = () => {
    if (broken) return;
    broken = true;
    const current = workerCache.get(safeLang);
    if (current === entry) {
      workerCache.delete(safeLang);
    }
  };
  entry.promise = (async () => {
    let rawWorker = null;
    try {
      const setup = resolveLocalTessdataSetup(safeLang);
      if (!setup) {
        console.warn(`[${logTag}] Keine lokalen Sprachdaten (${safeLang}) gefunden.`);
        markBroken();
        return null;
      }
      const tesseract = await import("tesseract.js");
      const initPromise = tesseract.createWorker(setup.tessLang, tesseract.OEM.LSTM_ONLY, {
        langPath: setup.langPath,
        gzip: true,
        cacheMethod: "none",
        logger: () => void 0,
        errorHandler: () => {
          markBroken();
        }
      });
      rawWorker = await withOcrTimeout(
        initPromise,
        initTimeoutMs,
        `createWorker(${safeLang})`
      );
      if (broken) {
        try {
          await withOcrTimeout(rawWorker.terminate(), 1e3, "terminate-stale");
        } catch {
        }
        return null;
      }
      const wrapped = wrapRawWorker(rawWorker, safeLang, markBroken);
      entry.worker = wrapped;
      return wrapped;
    } catch (err) {
      console.warn(`[${logTag}] Initialisierung (${safeLang}) fehlgeschlagen:`, err);
      markBroken();
      if (rawWorker) {
        try {
          await withOcrTimeout(rawWorker.terminate(), 1e3, "terminate-failed");
        } catch {
        }
      }
      return null;
    }
  })();
  workerCache.set(safeLang, entry);
  return entry.promise;
}
async function terminateSharedOcrWorkers(timeoutMs = 1500) {
  const entries = Array.from(workerCache.values());
  workerCache.clear();
  if (entries.length === 0) return;
  await Promise.allSettled(
    entries.map(async (entry) => {
      try {
        const resolved = entry.worker ?? await withOcrTimeout(entry.promise, 400, "await-init");
        if (resolved) {
          await withOcrTimeout(resolved.terminate(), timeoutMs, "terminate");
        }
      } catch {
      }
    })
  );
}

// src/omr/instrumentNameOcr.ts
var INSTRUMENT_CHAR_WHITELIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZ\xC4\xD6\xDCabcdefghijklmnopqrstuvwxyz\xE4\xF6\xFC\xDF0123456789 .\u2019-'-()/";
function getColumnInkCount(bin, width, x, y0, y1) {
  let ink = 0;
  for (let y = y0; y <= y1; y++) {
    if (bin[y * width + x] === 1) ink++;
  }
  return ink;
}
function findTextRightBoundary(bin, width, height, leftX, yTop, yBottom, avgGap) {
  const ys = Math.max(0, Math.floor(yTop));
  const ye = Math.min(height - 1, Math.ceil(yBottom));
  const spanH = Math.max(1, ye - ys + 1);
  const scanStart = Math.max(0, Math.floor(leftX) - 2);
  const maxBracketScan = Math.max(24, Math.round(avgGap * 4.2));
  const scanStop = Math.max(0, scanStart - maxBracketScan);
  let seenBracketInk = false;
  let emptyRun = 0;
  let lastBracketX = scanStart;
  for (let x = scanStart; x >= scanStop; x--) {
    const ink = getColumnInkCount(bin, width, x, ys, ye);
    const colRatio = ink / spanH;
    const isStrongVertical = ink >= Math.max(8, spanH * 0.28);
    const isAnyInk = ink >= 2 && colRatio >= 0.015;
    if (isStrongVertical) {
      seenBracketInk = true;
      emptyRun = 0;
      lastBracketX = x;
      continue;
    }
    if (seenBracketInk) {
      if (!isAnyInk) {
        emptyRun++;
        if (emptyRun >= 4) {
          return Math.max(0, x - 1);
        }
      } else {
        if (lastBracketX - x <= Math.max(18, avgGap * 2.1)) {
          emptyRun = 0;
          lastBracketX = x;
        } else {
          return Math.max(0, lastBracketX - 4);
        }
      }
    } else if (!isAnyInk) {
      emptyRun++;
      if (emptyRun >= Math.max(5, Math.round(avgGap * 0.6))) {
        return Math.max(0, x - 1);
      }
    }
  }
  return seenBracketInk ? Math.max(0, lastBracketX - 4) : Math.max(0, scanStart - 6);
}
function cropTextBandToPng(bin, width, height, textRightX, yTop, yBottom, avgGap) {
  if (textRightX < 12) return null;
  const ys = Math.max(0, Math.floor(yTop));
  const ye = Math.min(height - 1, Math.ceil(yBottom));
  const xMinLimit = 2;
  const xMaxLimit = Math.min(width - 1, Math.floor(textRightX));
  let minX = xMaxLimit + 1;
  let maxX = -1;
  let minY = ye + 1;
  let maxY = -1;
  let inkTotal = 0;
  const colInk = new Int32Array(Math.max(0, xMaxLimit - xMinLimit + 1));
  for (let x = xMinLimit; x <= xMaxLimit; x++) {
    let c = 0;
    for (let y = ys; y <= ye; y++) {
      if (bin[y * width + x] === 1) c++;
    }
    colInk[x - xMinLimit] = c;
  }
  let inText = false;
  let gapRun = 0;
  const maxWordGap = Math.max(18, Math.round(avgGap * 3.4));
  let leftCutX = xMinLimit;
  for (let x = xMaxLimit; x >= xMinLimit; x--) {
    const c = colInk[x - xMinLimit];
    if (c > 0) {
      inText = true;
      gapRun = 0;
    } else if (inText) {
      gapRun++;
      if (gapRun > maxWordGap) {
        leftCutX = x + gapRun;
        break;
      }
    }
  }
  if (!inText) return null;
  for (let y = ys; y <= ye; y++) {
    const rowOff = y * width;
    for (let x = leftCutX; x <= xMaxLimit; x++) {
      if (bin[rowOff + x] === 1) {
        inkTotal++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  const inkRatio = inkTotal / Math.max(1, boxW * boxH);
  if (boxW < 10 || boxH < 7 || inkRatio < 0.025 || inkRatio > 0.62) return null;
  const scale = boxH < 26 ? 2 : 1;
  const pad = 16;
  const outW = boxW * scale + pad * 2;
  const outH = boxH * scale + pad * 2;
  const png = new import_pngjs3.PNG({ width: outW, height: outH });
  png.data.fill(255);
  for (let y = 0; y < boxH; y++) {
    const srcOff = (minY + y) * width + minX;
    for (let x = 0; x < boxW; x++) {
      if (bin[srcOff + x] !== 1) continue;
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const dx = pad + x * scale + sx;
          const dy = pad + y * scale + sy;
          const di = (dy * outW + dx) * 4;
          png.data[di] = 0;
          png.data[di + 1] = 0;
          png.data[di + 2] = 0;
          png.data[di + 3] = 255;
        }
      }
    }
  }
  return { png: import_pngjs3.PNG.sync.write(png), boxW, boxH };
}
async function detectInstrumentNamesForSystems(bin, width, height, systems, options = {}) {
  if (systems.length === 0) return systems;
  const { overwriteExisting = false, language = "deu+eng", deadlineMs } = options;
  if (deadlineMs !== void 0 && Date.now() >= deadlineMs) return systems;
  const tasks = [];
  const handledGrandStaffIds = /* @__PURE__ */ new Set();
  for (const sys of systems) {
    const avgGap = Math.max(6, (sys.leftBottomY - sys.leftTopY) / 4 || 12);
    if (sys.staffGroupType === "grand-staff" && sys.grandStaffGroupId) {
      if (handledGrandStaffIds.has(sys.grandStaffGroupId)) continue;
      handledGrandStaffIds.add(sys.grandStaffGroupId);
      const group = systems.filter((s) => s.grandStaffGroupId === sys.grandStaffGroupId);
      const needsAny = overwriteExisting || group.some((s) => !s.partName?.trim());
      if (!needsAny) continue;
      tasks.push({
        systemIds: group.map((s) => s.id),
        leftX: Math.min(...group.map((s) => s.leftX)),
        yTop: Math.min(...group.map((s) => s.leftTopY)) - avgGap * 0.6,
        yBottom: Math.max(...group.map((s) => s.leftBottomY)) + avgGap * 0.6,
        avgGap
      });
    } else {
      if (!overwriteExisting && sys.partName?.trim()) continue;
      tasks.push({
        systemIds: [sys.id],
        leftX: sys.leftX,
        yTop: sys.leftTopY - avgGap * 1.1,
        yBottom: sys.leftBottomY + avgGap * 1.1,
        avgGap
      });
    }
  }
  if (tasks.length === 0) return systems;
  const crops = [];
  for (const task of tasks) {
    const textRightX = findTextRightBoundary(
      bin,
      width,
      height,
      task.leftX,
      task.yTop,
      task.yBottom,
      task.avgGap
    );
    const cropped = cropTextBandToPng(
      bin,
      width,
      height,
      textRightX,
      task.yTop,
      task.yBottom,
      task.avgGap
    );
    if (!cropped) continue;
    crops.push({
      task,
      png: cropped.png,
      isMultiLine: cropped.boxH > task.avgGap * 3.1
    });
  }
  if (crops.length === 0) return systems;
  const worker = await getSharedOcrWorker(language, { logTag: "instrument-ocr" });
  if (!worker) return systems;
  const tesseract = await import("tesseract.js");
  const detectedBySystemId = /* @__PURE__ */ new Map();
  for (const crop of crops) {
    if (deadlineMs !== void 0 && Date.now() >= deadlineMs) break;
    try {
      await worker.configure({
        tessedit_pageseg_mode: String(
          crop.isMultiLine ? tesseract.PSM.SINGLE_BLOCK : tesseract.PSM.SINGLE_LINE
        ),
        preserve_interword_spaces: "1",
        tessedit_char_whitelist: INSTRUMENT_CHAR_WHITELIST
      });
      const remainingMs = deadlineMs !== void 0 ? Math.max(1500, Math.min(8e3, deadlineMs - Date.now())) : 8e3;
      const res = await worker.recognize(crop.png, void 0, void 0, remainingMs);
      const matched = matchOcrInstrumentNameDetails(res.data.text ?? "");
      if (matched) {
        for (const id of crop.task.systemIds) {
          detectedBySystemId.set(id, matched);
        }
      }
    } catch (err) {
      console.warn("[instrument-ocr] Fehler bei Bereichserkennung:", err);
    }
  }
  if (detectedBySystemId.size === 0) return systems;
  return systems.map((sys) => {
    const found = detectedBySystemId.get(sys.id);
    if (!found) return sys;
    const nextName = overwriteExisting || !sys.partName?.trim() ? found.name : sys.partName;
    const nextAbbr = overwriteExisting || !sys.partAbbreviation?.trim() ? found.abbreviation ?? sys.partAbbreviation : sys.partAbbreviation;
    const nextTranspose = overwriteExisting || !sys.transpose ? found.option?.transpose ?? sys.transpose : sys.transpose;
    const nextMidi = overwriteExisting || !sys.midiProgram ? found.option?.midiProgram ?? sys.midiProgram : sys.midiProgram;
    return {
      ...sys,
      partName: nextName,
      partAbbreviation: nextAbbr,
      transpose: nextTranspose,
      midiProgram: nextMidi
    };
  });
}

// src/omr/chordSymbolOcr.ts
var import_pngjs4 = __toESM(require_png(), 1);
var CHORD_CHAR_WHITELIST = "ABCDEFGHIJKLMNOPQRSTUVWXYZ\xC4\xD6\xDCabcdefghijklmnopqrstuvwxyz\xE4\xF6\xFC\xDF0123456789#b/+-\u2013()[]\xB0\xBA\xF8\u0394\u266F\u266D.,";
var MAX_CHORD_OCR_CLUSTERS = 140;
function getSystemTopAtX(sys, x) {
  const span = Math.max(1, sys.rightX - sys.leftX);
  const t = Math.max(0, Math.min(1, (x - sys.leftX) / span));
  return sys.leftTopY + (sys.rightTopY - sys.leftTopY) * t;
}
function getSystemAvgGap(sys) {
  const lh = Math.max(16, sys.leftBottomY - sys.leftTopY);
  const rh = Math.max(16, sys.rightBottomY - sys.rightTopY);
  return Math.max(6, (lh + rh) / 8);
}
function findHeaderEndX(sys, clefs, keyBoxes, timeSignatures, globalTimeSig) {
  const avgGap = getSystemAvgGap(sys);
  let headerEnd = sys.leftX + avgGap * 2.2;
  const clef = clefs.find((c) => c.systemId === sys.id);
  if (clef) {
    headerEnd = Math.max(headerEnd, clef.x + (clef.width ?? avgGap * 2.5));
  }
  const kb = keyBoxes.find((k) => k.systemId === sys.id);
  if (kb && kb.endX > kb.x) {
    headerEnd = Math.max(headerEnd, kb.endX);
  }
  const ts = timeSignatures?.find((t) => t.systemId === sys.id && !t.cleared) ?? (globalTimeSig && !globalTimeSig.cleared && (!globalTimeSig.systemId || globalTimeSig.systemId === sys.id) ? globalTimeSig : void 0);
  if (ts && ts.x >= sys.leftX && ts.x < sys.rightX) {
    headerEnd = Math.max(headerEnd, ts.x + avgGap * 1.8);
  }
  return Math.min(sys.rightX - 10, Math.ceil(headerEnd));
}
function computeAutoSearchBand(bin, width, height, sys, prevSys) {
  const avgGap = getSystemAvgGap(sys);
  const topY = Math.min(sys.leftTopY, sys.rightTopY);
  const bandBottom = Math.max(12, Math.round(topY - avgGap * 0.3));
  const maxReach = Math.round(avgGap * 6.8);
  let bandTop = Math.max(4, bandBottom - maxReach);
  if (prevSys) {
    const prevBottom = Math.max(prevSys.leftBottomY, prevSys.rightBottomY);
    const interGap = bandBottom - prevBottom;
    const hardMinTop = Math.max(4, Math.round(prevBottom + avgGap * 0.6));
    if (interGap > avgGap * 3) {
      const scanStart = Math.max(hardMinTop, Math.round(prevBottom + avgGap * 1));
      const scanEnd = Math.max(scanStart + 4, bandBottom - Math.round(avgGap * 1.2));
      const x0 = Math.max(0, Math.floor(sys.leftX));
      const x1 = Math.min(width - 1, Math.ceil(sys.rightX));
      const spanW = Math.max(1, x1 - x0 + 1);
      let bestStart = -1;
      let bestEnd = -1;
      let curStart = -1;
      for (let y = scanStart; y <= Math.min(height - 1, scanEnd); y++) {
        let ink = 0;
        for (let x = x0; x <= x1; x += 2) {
          if (bin[y * width + x] === 1) ink++;
        }
        const ratio = ink * 2 / spanW;
        if (ratio < 8e-3) {
          if (curStart === -1) curStart = y;
        } else if (curStart !== -1) {
          if (y - curStart > bestEnd - bestStart) {
            bestStart = curStart;
            bestEnd = y;
          }
          curStart = -1;
        }
      }
      if (curStart !== -1 && scanEnd - curStart > bestEnd - bestStart) {
        bestStart = curStart;
        bestEnd = scanEnd;
      }
      if (bestEnd - bestStart >= Math.max(6, avgGap * 0.55)) {
        bandTop = Math.max(bandTop, Math.round((bestStart + bestEnd) * 0.5));
      } else {
        bandTop = Math.max(bandTop, hardMinTop);
      }
    } else {
      bandTop = Math.max(bandTop, hardMinTop);
    }
  }
  bandTop = Math.max(2, Math.min(bandBottom - 8, Math.round(bandTop)));
  return { topY: bandTop, bottomY: bandBottom };
}
function buildStemMask(bin, width, height, bx0, bx1, by0, staffTopLineY, avgGap) {
  const wSpan = bx1 - bx0 + 1;
  const mask = new Uint8Array(wSpan);
  const probeBottom = Math.min(height - 1, Math.round(staffTopLineY + avgGap * 0.2));
  const probeTop = Math.max(by0, Math.round(staffTopLineY - avgGap * 2.3));
  for (let x = bx0; x <= bx1; x++) {
    let run = 0;
    let maxRun = 0;
    for (let y = probeBottom; y >= probeTop; y--) {
      if (bin[y * width + x] === 1) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        if (run >= avgGap * 0.85) break;
        run = 0;
      }
    }
    if (maxRun >= Math.max(8, avgGap * 1.15)) {
      mask[x - bx0] = 1;
    }
  }
  return mask;
}
function extractComponents2D(bin, width, height, bx0, bx1, by0, by1, avgGap, staffTopLineY) {
  const cw = bx1 - bx0 + 1;
  const ch = by1 - by0 + 1;
  if (cw <= 4 || ch <= 4) return [];
  const stemColMask = buildStemMask(bin, width, height, bx0, bx1, by0, staffTopLineY, avgGap);
  const visited = new Uint8Array(cw * ch);
  const comps = [];
  const queueX = new Int32Array(cw * ch);
  const queueY = new Int32Array(cw * ch);
  const isStemRegion = (absX, absY) => stemColMask[absX - bx0] === 1 && absY >= staffTopLineY - avgGap * 2.2;
  for (let ly = 0; ly < ch; ly++) {
    const absY = by0 + ly;
    for (let lx = 0; lx < cw; lx++) {
      const idx = ly * cw + lx;
      if (visited[idx]) continue;
      const absX = bx0 + lx;
      if (bin[absY * width + absX] !== 1 || isStemRegion(absX, absY)) continue;
      let head = 0;
      let tail = 0;
      visited[idx] = 1;
      queueX[tail] = lx;
      queueY[tail] = ly;
      tail++;
      let minX = absX;
      let maxX = absX;
      let minY = absY;
      let maxY = absY;
      let inkCount = 0;
      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;
        const ax = bx0 + cx;
        const ay = by0 + cy;
        inkCount++;
        if (ax < minX) minX = ax;
        if (ax > maxX) maxX = ax;
        if (ay < minY) minY = ay;
        if (ay > maxY) maxY = ay;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= ch) continue;
          const nay = by0 + ny;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= cw) continue;
            const nIdx = ny * cw + nx;
            if (visited[nIdx]) continue;
            const nax = bx0 + nx;
            if (bin[nay * width + nax] === 1 && !isStemRegion(nax, nay)) {
              visited[nIdx] = 1;
              queueX[tail] = nx;
              queueY[tail] = ny;
              tail++;
            }
          }
        }
      }
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (inkCount < 3 || bh > avgGap * 3.2 || bw > avgGap * 8) continue;
      if (minY <= by0 && maxY >= by1 && bh > avgGap * 2.5) continue;
      comps.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, inkCount });
    }
  }
  return comps;
}
function groupIntoTextRows(comps, avgGap) {
  if (comps.length === 0) return [];
  const sortedByY = [...comps].sort(
    (a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2
  );
  const rawRows = [];
  for (const c of sortedByY) {
    const cMid = (c.y0 + c.y1) / 2;
    const cH = c.y1 - c.y0 + 1;
    let bestRow = null;
    let bestOverlapScore = -1;
    for (const row of rawRows) {
      const overlap = Math.min(row.y1, c.y1) - Math.max(row.y0, c.y0);
      const minH = Math.max(1, Math.min(row.y1 - row.y0 + 1, cH));
      const midDist = Math.abs(row.yMid - cMid);
      const sameRow = overlap >= minH * 0.25 || midDist <= Math.max(5, avgGap * 0.65);
      if (sameRow) {
        const score = overlap - midDist * 0.5;
        if (score > bestOverlapScore) {
          bestOverlapScore = score;
          bestRow = row;
        }
      }
    }
    if (bestRow) {
      bestRow.comps.push(c);
      bestRow.y0 = Math.min(bestRow.y0, c.y0);
      bestRow.y1 = Math.max(bestRow.y1, c.y1);
      bestRow.yMid = bestRow.comps.reduce((acc, item) => acc + (item.y0 + item.y1) / 2, 0) / bestRow.comps.length;
    } else {
      rawRows.push({ comps: [c], y0: c.y0, y1: c.y1, yMid: cMid });
    }
  }
  const tokenMergeGap = Math.max(5, Math.round(avgGap * 0.85));
  const rows = [];
  for (const rr of rawRows) {
    const sortedX = [...rr.comps].sort((a, b) => a.x0 - b.x0);
    const tokens = [];
    const parenBoxes = [];
    let cur = null;
    for (const c of sortedX) {
      const w = c.x1 - c.x0 + 1;
      const h = c.y1 - c.y0 + 1;
      const isThinParen = w <= Math.max(6, avgGap * 0.48) && h >= Math.max(9, avgGap * 1.15);
      if (isThinParen && c.inkCount / Math.max(1, w * h) < 0.48) {
        const touchesPrev = cur !== null && c.x0 - cur.x1 <= 3;
        if (!touchesPrev) {
          parenBoxes.push(c);
          continue;
        }
      }
      if (!cur) {
        cur = { ...c };
        continue;
      }
      if (c.x0 - cur.x1 <= tokenMergeGap) {
        cur.x0 = Math.min(cur.x0, c.x0);
        cur.y0 = Math.min(cur.y0, c.y0);
        cur.x1 = Math.max(cur.x1, c.x1);
        cur.y1 = Math.max(cur.y1, c.y1);
        cur.inkCount += c.inkCount;
      } else {
        tokens.push(cur);
        cur = { ...c };
      }
    }
    if (cur) tokens.push(cur);
    const validTokens = tokens.filter((t) => {
      const tw = t.x1 - t.x0 + 1;
      const th = t.y1 - t.y0 + 1;
      if (t.inkCount < 10) return false;
      if (tw < Math.max(5, avgGap * 0.35) || tw > avgGap * 10.5) return false;
      if (th < Math.max(6, avgGap * 0.55) || th > avgGap * 3) return false;
      const density = t.inkCount / Math.max(1, tw * th);
      if (density < 0.05 || density > 0.72) return false;
      return true;
    });
    if (validTokens.length === 0) continue;
    const heights = validTokens.map((t) => t.y1 - t.y0 + 1).sort((a, b) => a - b);
    const medianHeight = heights[Math.floor(heights.length / 2)];
    rows.push({
      yMid: rr.yMid,
      y0: Math.min(...validTokens.map((t) => t.y0)),
      y1: Math.max(...validTokens.map((t) => t.y1)),
      medianHeight,
      tokens: validTokens,
      parenBoxes
    });
  }
  return rows;
}
function cropClusterToPngBuffer(bin, width, height, box, pad = 10, scale = 2) {
  const cw = box.x1 - box.x0 + 1;
  const ch = box.y1 - box.y0 + 1;
  const outW = (cw + pad * 2) * scale;
  const outH = (ch + pad * 2) * scale;
  const png = new import_pngjs4.PNG({ width: outW, height: outH });
  png.data.fill(255);
  for (let y = 0; y < ch; y++) {
    const sy = box.y0 + y;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < cw; x++) {
      const sx = box.x0 + x;
      if (sx < 0 || sx >= width) continue;
      if (bin[sy * width + sx] === 1) {
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const ox = (x + pad) * scale + dx;
            const oy = (y + pad) * scale + dy;
            const idx = (oy * outW + ox) * 4;
            png.data[idx] = 0;
            png.data[idx + 1] = 0;
            png.data[idx + 2] = 0;
            png.data[idx + 3] = 255;
          }
        }
      }
    }
  }
  return import_pngjs4.PNG.sync.write(png);
}
function findAnchorNoteId(sysId, cx, avgGap, noteheads, rests) {
  let bestId;
  let bestDist = avgGap * 5.5;
  for (const nh of noteheads) {
    if (nh.systemId !== sysId) continue;
    const d = Math.abs(nh.x - cx);
    if (d < bestDist) {
      bestDist = d;
      bestId = nh.id;
    }
  }
  if (!bestId) {
    for (const r of rests) {
      if (r.systemId !== sysId) continue;
      const d = Math.abs(r.x - cx);
      if (d < bestDist) {
        bestDist = d;
        bestId = r.id;
      }
    }
  }
  return bestId;
}
function isFingeringOrNoiseToken(rawCleaned) {
  if (!rawCleaned) return true;
  if (/^[-–—+.,;:()[\]]+$/.test(rawCleaned)) return true;
  if (/^[-–—+]?\d+(?:[-–—/]\d+)*$/.test(rawCleaned)) return true;
  if (/^(?:pp+|p|mp|mf|ff+|f|sfz?|rit|cresc|fine|dc|ds|al)$/i.test(rawCleaned) && rawCleaned !== "F") {
    return true;
  }
  return false;
}
async function detectChordSymbolsForSystems(bin, width, height, systems, options = {}) {
  if (systems.length === 0) {
    return {
      harmonies: [],
      detectedNotation: "en",
      scannedClusters: 0,
      resolvedSearchBands: {}
    };
  }
  const ordered = [...systems].sort(
    (a, b) => (a.leftTopY + a.rightTopY) / 2 - (b.leftTopY + b.rightTopY) / 2
  );
  const resolvedSearchBands = {};
  const rowsBySystem = [];
  let totalCandidateTokens = 0;
  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    const sys = ordered[sIdx];
    const prevSys = sIdx > 0 ? ordered[sIdx - 1] : null;
    const manual = options.searchBands?.[sys.id];
    const band = manual && Number.isFinite(manual.topY) && Number.isFinite(manual.bottomY) && manual.bottomY > manual.topY + 6 ? {
      topY: Math.max(0, Math.min(height - 8, Math.round(manual.topY))),
      bottomY: Math.max(8, Math.min(height - 1, Math.round(manual.bottomY)))
    } : computeAutoSearchBand(bin, width, height, sys, prevSys);
    resolvedSearchBands[sys.id] = band;
    if (band.bottomY <= band.topY + 6) continue;
    const avgGap = getSystemAvgGap(sys);
    const xStart = findHeaderEndX(
      sys,
      options.clefs ?? [],
      options.keyBoxes ?? [],
      options.timeSignatures,
      options.timeSignature
    );
    const xEnd = sys.rightX - 4;
    if (xEnd <= xStart + 10) continue;
    const comps = extractComponents2D(
      bin,
      width,
      height,
      Math.max(0, Math.floor(xStart)),
      Math.min(width - 1, Math.ceil(xEnd)),
      Math.max(0, Math.floor(band.topY)),
      Math.min(height - 1, Math.ceil(band.bottomY)),
      avgGap,
      getSystemTopAtX(sys, (xStart + xEnd) / 2)
    );
    const rows = groupIntoTextRows(comps, avgGap);
    if (rows.length === 0) continue;
    rowsBySystem.push({ sys, avgGap, rows });
    for (const r of rows) totalCandidateTokens += r.tokens.length;
  }
  const deadlineMs = options.deadlineMs;
  if (totalCandidateTokens === 0 || deadlineMs !== void 0 && Date.now() >= deadlineMs) {
    return {
      harmonies: [],
      detectedNotation: "en",
      scannedClusters: 0,
      resolvedSearchBands
    };
  }
  const worker = await getSharedOcrWorker(options.language ?? "deu+eng", {
    logTag: "chord-ocr"
  });
  if (!worker) {
    return {
      harmonies: [],
      detectedNotation: "en",
      scannedClusters: 0,
      resolvedSearchBands
    };
  }
  const tesseract = await import("tesseract.js");
  await worker.configure({
    tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_WORD),
    preserve_interword_spaces: "0",
    tessedit_char_whitelist: CHORD_CHAR_WHITELIST
  });
  const selectedEntries = [];
  let scannedClusters = 0;
  let budgetHit = false;
  for (const { sys, avgGap, rows } of rowsBySystem) {
    if (budgetHit) break;
    const hasManualBand = Boolean(options.searchBands?.[sys.id]);
    const scoredRows = [];
    for (const row of rows) {
      if (budgetHit) break;
      const rowEntries = [];
      let chordHitCount = 0;
      let multiCharChordCount = 0;
      let fingeringCount = 0;
      let nonChordWordCount = 0;
      let confSum = 0;
      for (let tIdx = 0; tIdx < row.tokens.length; tIdx++) {
        if (scannedClusters >= MAX_CHORD_OCR_CLUSTERS || deadlineMs !== void 0 && Date.now() >= deadlineMs) {
          budgetHit = true;
          break;
        }
        const box = row.tokens[tIdx];
        scannedClusters++;
        try {
          const pngBuf = cropClusterToPngBuffer(bin, width, height, box, 10, 2);
          const remainingMs = deadlineMs !== void 0 ? Math.max(1500, Math.min(6e3, deadlineMs - Date.now())) : 6e3;
          const result = await worker.recognize(pngBuf, void 0, void 0, remainingMs);
          const rawOut = result.data.text ?? "";
          const text = normalizeChordOcrText(rawOut);
          const conf = Number(result.data.confidence ?? 0);
          if (!text) continue;
          if (isFingeringOrNoiseToken(text)) {
            fingeringCount++;
            continue;
          }
          if (conf < 38) continue;
          const parsed = parseChordSymbol(rawOut, options.notationMode ?? "auto");
          if (parsed) {
            const boxH = box.y1 - box.y0 + 1;
            const boxW = box.x1 - box.x0 + 1;
            const isTinySingleLetter = text.length === 1 && (boxH < avgGap * 1.15 || boxW < avgGap * 0.55);
            if (isTinySingleLetter && conf < 72) {
              fingeringCount++;
              continue;
            }
            const maxParenDist = Math.max(18, avgGap * 2.4);
            const prevTokenRight = tIdx > 0 ? row.tokens[tIdx - 1].x1 : -Infinity;
            const nextTokenLeft = tIdx < row.tokens.length - 1 ? row.tokens[tIdx + 1].x0 : Infinity;
            let leftParen = null;
            let rightParen = null;
            for (const p of row.parenBoxes) {
              const pH = p.y1 - p.y0 + 1;
              const vOverlap = Math.min(box.y1, p.y1) - Math.max(box.y0, p.y0);
              if (vOverlap < Math.min(boxH, pH) * 0.35) continue;
              const gapLeft = box.x0 - p.x1;
              if (gapLeft >= -2 && gapLeft <= maxParenDist && p.x0 > prevTokenRight - 2) {
                if (!leftParen || gapLeft < box.x0 - leftParen.x1) {
                  leftParen = p;
                }
              }
              const gapRight = p.x0 - box.x1;
              if (gapRight >= -2 && gapRight <= maxParenDist && p.x1 < nextTokenLeft + 2) {
                if (!rightParen || gapRight < rightParen.x0 - box.x1) {
                  rightParen = p;
                }
              }
            }
            const isParenthesized = Boolean(
              parsed.parenthesized || leftParen && rightParen
            );
            const effectiveBox = leftParen && rightParen ? {
              x0: leftParen.x0,
              y0: Math.min(box.y0, leftParen.y0, rightParen.y0),
              x1: rightParen.x1,
              y1: Math.max(box.y1, leftParen.y1, rightParen.y1),
              inkCount: box.inkCount + leftParen.inkCount + rightParen.inkCount
            } : box;
            chordHitCount++;
            if (text.length >= 2) multiCharChordCount++;
            confSum += conf;
            rowEntries.push({
              box: effectiveBox,
              rawText: isParenthesized && !parsed.rawText.startsWith("(") ? `(${parsed.rawText})` : parsed.rawText,
              confidence: conf,
              parenthesized: isParenthesized || void 0
            });
          } else {
            nonChordWordCount++;
          }
        } catch {
        }
      }
      if (rowEntries.length === 0) continue;
      const avgConf = confSum / rowEntries.length;
      const heightBonus = Math.min(2, row.medianHeight / Math.max(8, avgGap));
      const score = chordHitCount * 4 + multiCharChordCount * 2.5 + avgConf / 100 * 2 + heightBonus * 1.5 - fingeringCount * 2.5 - nonChordWordCount * 2;
      scoredRows.push({
        sys,
        row,
        avgGap,
        entries: rowEntries,
        score,
        chordHitCount,
        fingeringCount
      });
    }
    if (scoredRows.length === 0) continue;
    if (hasManualBand) {
      for (const sr of scoredRows) {
        if (sr.chordHitCount > sr.fingeringCount || sr.score >= 3) {
          for (const e of sr.entries) {
            selectedEntries.push({ sys: sr.sys, avgGap: sr.avgGap, ...e });
          }
        }
      }
    } else {
      scoredRows.sort((a, b) => b.score - a.score);
      const best = scoredRows[0];
      if (best.score > 1.2) {
        for (const e of best.entries) {
          selectedEntries.push({ sys: best.sys, avgGap: best.avgGap, ...e });
        }
      }
    }
  }
  const effectiveMode = options.notationMode === "de" || options.notationMode === "en" ? options.notationMode : detectChordNotationMode(selectedEntries.map((c) => c.rawText));
  const harmonies = [];
  const noteheads = options.noteheads ?? [];
  const rests = options.rests ?? [];
  for (let i = 0; i < selectedEntries.length; i++) {
    const cand = selectedEntries[i];
    const parsed = parseChordSymbol(cand.rawText, effectiveMode);
    if (!parsed) continue;
    const cx = Math.round((cand.box.x0 + cand.box.x1) / 2);
    const anchorNoteId = findAnchorNoteId(cand.sys.id, cx, cand.avgGap, noteheads, rests);
    const isParen = Boolean(cand.parenthesized || parsed.parenthesized);
    harmonies.push({
      id: `harm-${cand.sys.id}-${i}-${cand.box.x0}`,
      systemId: cand.sys.id,
      x: cand.box.x0,
      y: cand.box.y0,
      width: cand.box.x1 - cand.box.x0,
      height: cand.box.y1 - cand.box.y0,
      rawText: isParen && !parsed.rawText.startsWith("(") ? `(${parsed.rawText})` : parsed.rawText,
      displayText: formatChordSymbol(
        { ...parsed, parenthesized: isParen },
        effectiveMode,
        "unicode"
      ),
      parenthesized: isParen || void 0,
      rootStep: parsed.rootStep,
      rootAlter: parsed.rootAlter,
      kind: parsed.kind,
      kindText: parsed.kindText,
      bassStep: parsed.bassStep,
      bassAlter: parsed.bassAlter,
      anchorNoteId,
      confidence: Math.round(cand.confidence),
      source: "ocr"
    });
  }
  return {
    harmonies,
    detectedNotation: effectiveMode,
    scannedClusters,
    resolvedSearchBands
  };
}

// src/omr/lyricOcr.ts
var import_pngjs5 = __toESM(require_png(), 1);
var MAX_LYRIC_RESCUES_PER_ROW = 24;
var MAX_LYRIC_TOTAL_RESCUES = 100;
function getSystemAvgGap2(sys) {
  const lh = Math.max(16, sys.leftBottomY - sys.leftTopY);
  const rh = Math.max(16, sys.rightBottomY - sys.rightTopY);
  return Math.max(6, (lh + rh) / 8);
}
function getSystemBottomAtX(sys, x) {
  const span = Math.max(1, sys.rightX - sys.leftX);
  const t = Math.max(0, Math.min(1, (x - sys.leftX) / span));
  return sys.leftBottomY + (sys.rightBottomY - sys.leftBottomY) * t;
}
function getSystemHeaderRightX(sys, avgGap, clefs, keyBoxes, timeSignature, timeSignatures) {
  let maxX = sys.leftX + avgGap * 2.4;
  for (const c of clefs) {
    if (c.systemId === sys.id) {
      maxX = Math.max(maxX, c.x + (c.width ?? avgGap * 2.2) + avgGap * 0.2);
    }
  }
  for (const kb of keyBoxes) {
    if (kb.systemId === sys.id && kb.fifths !== 0) {
      maxX = Math.max(maxX, kb.endX + avgGap * 0.2);
    }
  }
  const tsList = timeSignatures && timeSignatures.length > 0 ? timeSignatures : timeSignature ? [timeSignature] : [];
  for (const ts of tsList) {
    if (!ts.systemId || ts.systemId === sys.id) {
      maxX = Math.max(maxX, (ts.x ?? sys.leftX + avgGap * 4) + avgGap * 1.8);
    }
  }
  return maxX;
}
function detectBandAndRowsForSystem(bin, width, height, sys, nextSys, noteheads, rests, harmonies, options = {}) {
  const avgGap = getSystemAvgGap2(sys);
  const bottomY = Math.max(sys.leftBottomY, sys.rightBottomY);
  const minAllowedTop = Math.min(height - 20, Math.round(bottomY + Math.max(7, avgGap * 1.3)));
  const xStart = Math.max(0, Math.floor(sys.leftX - avgGap * 0.4));
  const xEnd = Math.min(width - 1, Math.ceil(sys.rightX - 4));
  const manualBand = options.manualBand;
  let scanTop = minAllowedTop;
  let scanBottom = Math.min(height - 4, Math.round(scanTop + avgGap * 22));
  let isManualBounds = false;
  if (manualBand && Number.isFinite(manualBand.topY) && Number.isFinite(manualBand.bottomY) && manualBand.bottomY > manualBand.topY + 6) {
    scanTop = Math.max(0, Math.min(height - 10, Math.round(manualBand.topY)));
    scanBottom = Math.max(scanTop + 12, Math.min(height - 2, Math.round(manualBand.bottomY)));
    isManualBounds = true;
  } else if (nextSys) {
    const nextTop = Math.min(nextSys.leftTopY, nextSys.rightTopY);
    let upperBoundOfNext = Math.round(nextTop - avgGap * 1.9);
    const nextHarmonies = harmonies.filter((h) => h.systemId === nextSys.id);
    if (nextHarmonies.length > 0) {
      const minHy = Math.min(...nextHarmonies.map((h) => h.y));
      upperBoundOfNext = Math.min(upperBoundOfNext, Math.round(minHy - Math.max(4, avgGap * 0.5)));
    } else if (options.chordSearchBands?.[nextSys.id]) {
      const nextChordBand = options.chordSearchBands[nextSys.id];
      if (nextChordBand.topY > bottomY + avgGap * 2.5) {
        upperBoundOfNext = Math.min(upperBoundOfNext, Math.round(nextChordBand.topY - 2));
      }
    }
    scanBottom = Math.max(scanTop + 14, Math.min(height - 4, upperBoundOfNext));
  }
  let clusters = [];
  if (xEnd > xStart + 10 && scanBottom > scanTop + 6) {
    const headerRightX = getSystemHeaderRightX(
      sys,
      avgGap,
      options.clefs ?? [],
      options.keyBoxes ?? [],
      options.timeSignature,
      options.timeSignatures
    );
    const comps = extractLyricComponents2D(
      bin,
      width,
      height,
      sys,
      xStart,
      xEnd,
      scanTop,
      scanBottom,
      avgGap,
      headerRightX,
      noteheads,
      rests,
      options.barlines ?? [],
      options.beams ?? [],
      options.arcs ?? []
    );
    clusters = groupIntoLyricRows(comps, avgGap);
    if (!isManualBounds && clusters.length > 0) {
      const sysNoteCount = noteheads.filter((n) => n.systemId === sys.id).length;
      const maxRowGlyphs = clusters.reduce((m, c) => Math.max(m, c.rawGlyphCount), 0);
      while (clusters.length > 0) {
        const first = clusters[0];
        const distBelowStaff = first.yMid - bottomY;
        const looksLikeNoteResidual = first.y0 < bottomY + avgGap * 1.65 && first.tokens.length <= Math.max(3, Math.floor(sysNoteCount * 0.4)) || distBelowStaff < avgGap * 3.8 && (first.rawGlyphCount < 4 || first.tokens.length <= 2 && first.rawGlyphCount < 6 || clusters.length >= 2 && maxRowGlyphs >= 10 && first.rawGlyphCount <= Math.max(6, Math.floor(maxRowGlyphs * 0.42))) && sysNoteCount >= 4;
        if (looksLikeNoteResidual) {
          clusters.shift();
        } else {
          break;
        }
      }
      if (nextSys && clusters.length >= 2) {
        const nextTop = Math.min(nextSys.leftTopY, nextSys.rightTopY);
        const nextHasHarmonies = harmonies.some((h) => h.systemId === nextSys.id);
        if (!nextHasHarmonies) {
          while (clusters.length >= 2) {
            const gaps = [];
            for (let i = 1; i < clusters.length; i++) {
              gaps.push(Math.max(0, clusters[i].y0 - clusters[i - 1].y1));
            }
            const sortedGaps = [...gaps].sort((a, b) => a - b);
            const medianGap = sortedGaps.length > 0 ? sortedGaps[Math.floor(sortedGaps.length / 2)] : avgGap;
            const last = clusters[clusters.length - 1];
            const prev = clusters[clusters.length - 2];
            const lastGap = last.y0 - prev.y1;
            const distToNext = nextTop - last.y1;
            const isNearNext = distToNext <= avgGap * 3.5;
            const isSparseOrDetached = last.tokens.length <= 2 || lastGap > Math.max(avgGap * 2.2, medianGap * 1.9);
            if (isNearNext && isSparseOrDetached) {
              clusters.pop();
            } else {
              break;
            }
          }
        }
      }
    }
  }
  const rowPadY = Math.max(3, Math.round(avgGap * 0.28));
  let finalTopY = isManualBounds ? scanTop : Math.min(height - 20, Math.round(bottomY + Math.max(8, avgGap * 1.35)));
  let finalBottomY = isManualBounds ? scanBottom : Math.min(height - 4, Math.max(finalTopY + 24, Math.round(bottomY + avgGap * 6.5)));
  let resolvedRows = [];
  if (manualBand?.rows && manualBand.rows.length > 0) {
    const existingRows = [...manualBand.rows].sort((a, b) => (a.yTop + a.yBottom) / 2 - (b.yTop + b.yBottom) / 2).map((r, idx) => {
      const rH = Math.max(14, r.yBottom - r.yTop);
      const clampedTop = Math.max(scanTop, Math.min(scanBottom - 10, Math.round(r.yTop)));
      const clampedBot = Math.max(clampedTop + 10, Math.min(scanBottom, Math.round(clampedTop + rH)));
      return {
        ...r,
        id: r.id || `lrow-${sys.id}-${idx + 1}`,
        systemId: sys.id,
        yTop: clampedTop,
        yBottom: clampedBot,
        verses: r.verses && r.verses.length > 0 ? r.verses : [idx + 1],
        repeats: r.repeats ?? []
      };
    });
    const extraRows = [];
    for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
      const c = clusters[cIdx];
      const cMid = (c.y0 + c.y1) / 2;
      const covered = existingRows.some((r) => cMid >= r.yTop - 3 && cMid <= r.yBottom + 3);
      if (!covered) {
        extraRows.push({
          id: `lrow-${sys.id}-auto-${c.y0}`,
          systemId: sys.id,
          yTop: Math.max(scanTop, c.y0 - rowPadY),
          yBottom: Math.min(scanBottom, c.y1 + rowPadY),
          verses: [existingRows.length + extraRows.length + 1],
          repeats: []
        });
      }
    }
    resolvedRows = [...existingRows, ...extraRows].sort(
      (a, b) => (a.yTop + a.yBottom) / 2 - (b.yTop + b.yBottom) / 2
    );
  } else if (clusters.length > 0) {
    resolvedRows = clusters.map((c, idx) => ({
      id: `lrow-${sys.id}-${idx + 1}-${c.y0}`,
      systemId: sys.id,
      yTop: Math.max(scanTop, c.y0 - rowPadY),
      yBottom: Math.min(scanBottom, c.y1 + rowPadY),
      verses: [idx + 1],
      repeats: []
    }));
    for (let i = 1; i < resolvedRows.length; i++) {
      if (resolvedRows[i].yTop < resolvedRows[i - 1].yBottom) {
        const mid = Math.round((resolvedRows[i - 1].yBottom + resolvedRows[i].yTop) / 2);
        resolvedRows[i - 1].yBottom = Math.max(resolvedRows[i - 1].yTop + 10, mid);
        resolvedRows[i].yTop = Math.min(resolvedRows[i].yBottom - 10, mid);
      }
    }
    if (!isManualBounds) {
      finalTopY = Math.max(minAllowedTop, resolvedRows[0].yTop - 2);
      finalBottomY = Math.min(
        height - 2,
        Math.max(
          finalTopY + 18,
          resolvedRows[resolvedRows.length - 1].yBottom + Math.max(4, Math.round(avgGap * 0.25))
        )
      );
    }
  } else if (!isManualBounds) {
    resolvedRows = [];
  }
  return {
    band: {
      topY: Math.round(finalTopY),
      bottomY: Math.round(Math.max(finalTopY + 14, finalBottomY)),
      rows: resolvedRows
    },
    clusters
  };
}
function buildDownStemMask(bin, width, height, bx0, bx1, by1, staffBottomLineY, avgGap) {
  const wSpan = bx1 - bx0 + 1;
  const mask = new Uint8Array(wSpan);
  const probeTop = Math.max(0, Math.round(staffBottomLineY - avgGap * 0.35));
  const probeBottom = Math.min(height - 1, Math.min(by1, Math.round(staffBottomLineY + avgGap * 3.2)));
  for (let x = bx0; x <= bx1; x++) {
    let run = 0;
    let maxRun = 0;
    for (let y = probeTop; y <= probeBottom; y++) {
      if (bin[y * width + x] === 1) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        if (run >= avgGap * 0.85) break;
        run = 0;
      }
    }
    if (maxRun >= Math.max(6, avgGap * 0.95)) {
      mask[x - bx0] = 1;
    }
  }
  return mask;
}
function extractLyricComponents2D(bin, width, height, sys, bx0, bx1, by0, by1, avgGap, headerRightX, noteheads, rests, barlines, beams, arcs) {
  const cw = bx1 - bx0 + 1;
  const ch = by1 - by0 + 1;
  if (cw <= 4 || ch <= 4) return [];
  const midBottomY = getSystemBottomAtX(sys, (bx0 + bx1) / 2);
  const stemColMask = buildDownStemMask(bin, width, height, bx0, bx1, by1, midBottomY, avgGap);
  const exclRects = [];
  if (headerRightX > bx0) {
    exclRects.push({
      x0: bx0,
      y0: by0,
      x1: headerRightX,
      y1: Math.min(by1, midBottomY + avgGap * 1.65)
    });
  }
  for (const bl of barlines) {
    if (bl.systemId !== sys.id) continue;
    const sb = getSystemBottomAtX(sys, bl.x);
    exclRects.push({
      x0: bl.x - 3,
      y0: sb - avgGap * 0.5,
      x1: bl.x + 3,
      y1: sb + avgGap * 0.85
    });
  }
  for (const nh of noteheads) {
    if (nh.systemId !== sys.id) continue;
    const sb = getSystemBottomAtX(sys, nh.x);
    if (nh.y >= sb - avgGap * 0.6) {
      exclRects.push({
        x0: nh.x - avgGap * 1.05,
        y0: nh.y - avgGap * 0.9,
        x1: nh.x + avgGap * 1.05,
        y1: nh.y + avgGap * 0.95
      });
      for (let k = 1; k <= 3; k++) {
        const ledgerY = sb + k * avgGap;
        if (nh.y >= ledgerY - avgGap * 0.55) {
          exclRects.push({
            x0: nh.x - avgGap * 1.45,
            y0: ledgerY - 3,
            x1: nh.x + avgGap * 1.45,
            y1: ledgerY + 3
          });
        }
      }
    }
    const isDownStem = nh.stemDirection === "down" || nh.voices && nh.voices.some((v) => v === 2 || v === 4);
    if (isDownStem && nh.y >= sb - avgGap * 2.2) {
      exclRects.push({
        x0: nh.x - avgGap * 0.85,
        y0: Math.max(by0, nh.y),
        x1: nh.x + avgGap * 0.5,
        y1: Math.min(sb + avgGap * 3.8, nh.y + avgGap * 3.6)
      });
    }
  }
  for (const r of rests) {
    if (r.systemId !== sys.id) continue;
    const sb = getSystemBottomAtX(sys, r.x);
    if (r.y >= sb - avgGap * 0.4) {
      exclRects.push({
        x0: r.x - avgGap * 0.85,
        y0: r.y - avgGap * 1.1,
        x1: r.x + avgGap * 0.85,
        y1: r.y + avgGap * 1.1
      });
    }
  }
  const belowBeams = beams.filter(
    (b) => b.systemId === sys.id && (b.startY >= getSystemBottomAtX(sys, b.startX) - avgGap * 0.4 || b.endY >= getSystemBottomAtX(sys, b.endX) - avgGap * 0.4)
  );
  const noteById = new Map(noteheads.map((nh) => [nh.id, nh]));
  const relevantArcGeoms = arcs.map((a) => {
    const n1 = noteById.get(a.startNoteId);
    const n2 = noteById.get(a.endNoteId);
    if (!n1 || !n2) return null;
    const startY = n1.y + (a.placement === "below" ? avgGap * 0.6 : -avgGap * 0.6);
    const endY = n2.y + (a.placement === "below" ? avgGap * 0.6 : -avgGap * 0.6);
    const dir = a.placement === "below" ? 1 : -1;
    const arch = Math.max(avgGap * 0.7, a.archHeight || avgGap * 1.4) * dir;
    const minArcY = Math.min(startY, endY, (startY + endY) / 2 + arch);
    const maxArcY = Math.max(startY, endY, (startY + endY) / 2 + arch);
    if (maxArcY < by0 - 4 || minArcY > by1 + 4) return null;
    const isCurrentBelow = a.systemId === sys.id && (a.placement === "below" || Math.max(n1.y, n2.y) >= midBottomY - avgGap);
    const isAdjacentAbove = a.systemId !== sys.id && a.placement === "above";
    if (!isCurrentBelow && !isAdjacentAbove) return null;
    return { startX: n1.x, endX: n2.x, startY, endY, curveOffsetY: arch };
  }).filter((g) => g !== null);
  const isMasked = (absX, absY) => {
    const sbAtX = getSystemBottomAtX(sys, absX);
    if (absX - bx0 >= 0 && absX - bx0 < stemColMask.length && stemColMask[absX - bx0] === 1 && absY <= sbAtX + avgGap * 2.9) {
      return true;
    }
    for (const ex of exclRects) {
      if (absX >= ex.x0 && absX <= ex.x1 && absY >= ex.y0 && absY <= ex.y1) return true;
    }
    for (const bm of belowBeams) {
      const minX = Math.min(bm.startX, bm.endX) - 3;
      const maxX = Math.max(bm.startX, bm.endX) + 3;
      if (absX >= minX && absX <= maxX) {
        const span = Math.max(1, bm.endX - bm.startX);
        const t = Math.max(0, Math.min(1, (absX - bm.startX) / span));
        const beamY = bm.startY + (bm.endY - bm.startY) * t;
        if (Math.abs(absY - beamY) <= avgGap * 0.72) return true;
      }
    }
    for (const arc of relevantArcGeoms) {
      const minX = Math.min(arc.startX, arc.endX) - 3;
      const maxX = Math.max(arc.startX, arc.endX) + 3;
      if (absX >= minX && absX <= maxX) {
        const span = Math.max(1, arc.endX - arc.startX);
        const t = Math.max(0, Math.min(1, (absX - arc.startX) / span));
        const midY = (arc.startY + arc.endY) / 2 + arc.curveOffsetY;
        const omt = 1 - t;
        const arcY = omt * omt * arc.startY + 2 * omt * t * midY + t * t * arc.endY;
        if (Math.abs(absY - arcY) <= Math.max(4, avgGap * 0.48)) return true;
      }
    }
    return false;
  };
  const visited = new Uint8Array(cw * ch);
  const comps = [];
  const queueX = new Int32Array(cw * ch);
  const queueY = new Int32Array(cw * ch);
  for (let ly = 0; ly < ch; ly++) {
    const absY = by0 + ly;
    for (let lx = 0; lx < cw; lx++) {
      const idx = ly * cw + lx;
      if (visited[idx]) continue;
      const absX = bx0 + lx;
      if (bin[absY * width + absX] !== 1 || isMasked(absX, absY)) continue;
      let head = 0;
      let tail = 0;
      visited[idx] = 1;
      queueX[tail] = lx;
      queueY[tail] = ly;
      tail++;
      let minX = absX;
      let maxX = absX;
      let minY = absY;
      let maxY = absY;
      let inkCount = 0;
      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;
        const ax = bx0 + cx;
        const ay = by0 + cy;
        inkCount++;
        if (ax < minX) minX = ax;
        if (ax > maxX) maxX = ax;
        if (ay < minY) minY = ay;
        if (ay > maxY) maxY = ay;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= ch) continue;
          const nay = by0 + ny;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= cw) continue;
            const nIdx = ny * cw + nx;
            if (visited[nIdx]) continue;
            const nax = bx0 + nx;
            if (bin[nay * width + nax] === 1 && !isMasked(nax, nay)) {
              visited[nIdx] = 1;
              queueX[tail] = nx;
              queueY[tail] = ny;
              tail++;
            }
          }
        }
      }
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (inkCount < 2) continue;
      if (bh > Math.max(24, avgGap * 3.8) || bw > avgGap * 16) continue;
      if (minY <= by0 && maxY >= by1 && bh > avgGap * 2.5) continue;
      const boxArea = bw * bh;
      const fillRatio = inkCount / Math.max(1, boxArea);
      if (bw >= avgGap * 2.3 && fillRatio < 0.14 && bh >= avgGap * 0.55) {
        continue;
      }
      comps.push({ x0: minX, y0: minY, x1: maxX, y1: maxY, inkCount });
    }
  }
  return comps;
}
function isHorizontalDashComp(c, avgGap) {
  const bw = c.x1 - c.x0 + 1;
  const bh = c.y1 - c.y0 + 1;
  return bw >= 3 && bw <= avgGap * 1.4 && bh >= 1 && bh <= Math.max(4, avgGap * 0.4) && bw / bh >= 1.75;
}
function isHorizontalExtenderComp(c, avgGap) {
  const bw = c.x1 - c.x0 + 1;
  const bh = c.y1 - c.y0 + 1;
  return bw > avgGap * 1.4 && bh >= 1 && bh <= Math.max(4, avgGap * 0.35) && bw / bh >= 4;
}
function isSmallDiacriticOrPunct(c, avgGap) {
  const bw = c.x1 - c.x0 + 1;
  const bh = c.y1 - c.y0 + 1;
  return bw <= Math.max(5, avgGap * 0.4) && bh <= Math.max(5, avgGap * 0.4) && c.inkCount <= Math.max(14, Math.round(avgGap * 1.4));
}
function groupIntoLyricRows(comps, avgGap) {
  if (comps.length === 0) return [];
  const dashes = [];
  const extenders = [];
  const smallMarks = [];
  const bodyComps = [];
  for (const c of comps) {
    if (isHorizontalExtenderComp(c, avgGap)) {
      extenders.push(c);
    } else if (isHorizontalDashComp(c, avgGap)) {
      dashes.push(c);
    } else if (isSmallDiacriticOrPunct(c, avgGap)) {
      smallMarks.push(c);
    } else {
      bodyComps.push(c);
    }
  }
  if (bodyComps.length === 0) return [];
  const sortedBodies = [...bodyComps].sort(
    (a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2
  );
  const rawRows = [];
  for (const c of sortedBodies) {
    const cMid = (c.y0 + c.y1) / 2;
    const cH = c.y1 - c.y0 + 1;
    let bestRow = null;
    let bestScore = -1;
    for (const row of rawRows) {
      const overlap = Math.min(row.y1, c.y1) - Math.max(row.y0, c.y0);
      const minH = Math.max(1, Math.min(row.y1 - row.y0 + 1, cH));
      const midDist = Math.abs(row.yMid - cMid);
      const sameRow = overlap >= minH * 0.22 || midDist <= Math.max(5, avgGap * 0.65);
      if (sameRow) {
        const score = overlap - midDist * 0.5;
        if (score > bestScore) {
          bestScore = score;
          bestRow = row;
        }
      }
    }
    if (bestRow) {
      bestRow.glyphs.push(c);
      bestRow.y0 = Math.min(bestRow.y0, c.y0);
      bestRow.y1 = Math.max(bestRow.y1, c.y1);
      bestRow.yMid = bestRow.glyphs.reduce((sum, g) => sum + (g.y0 + g.y1) / 2, 0) / bestRow.glyphs.length;
    } else {
      rawRows.push({
        glyphs: [c],
        dashes: [],
        extenders: [],
        y0: c.y0,
        y1: c.y1,
        yMid: cMid
      });
    }
  }
  rawRows.sort((a, b) => a.yMid - b.yMid);
  for (const m of smallMarks) {
    const mMidY = (m.y0 + m.y1) / 2;
    const mMidX = (m.x0 + m.x1) / 2;
    let bestRow = null;
    let bestDist = avgGap * 1.1;
    for (const row of rawRows) {
      const topLimit = row.y0 - Math.max(6, avgGap * 0.65);
      const botLimit = row.y1 + Math.max(4, avgGap * 0.45);
      if (mMidY >= topLimit && mMidY <= botLimit) {
        const d = Math.abs(mMidY - row.yMid);
        if (d < bestDist) {
          bestDist = d;
          bestRow = row;
        }
      }
    }
    if (!bestRow) continue;
    const hostGlyph = bestRow.glyphs.find(
      (g) => mMidX >= g.x0 - 4 && mMidX <= g.x1 + 4
    );
    if (hostGlyph) {
      hostGlyph.x0 = Math.min(hostGlyph.x0, m.x0);
      hostGlyph.y0 = Math.min(hostGlyph.y0, m.y0);
      hostGlyph.x1 = Math.max(hostGlyph.x1, m.x1);
      hostGlyph.y1 = Math.max(hostGlyph.y1, m.y1);
      hostGlyph.inkCount += m.inkCount;
    } else {
      bestRow.glyphs.push(m);
    }
  }
  for (const dash of dashes) {
    const dMidY = (dash.y0 + dash.y1) / 2;
    let bestRow = null;
    let bestDist = avgGap * 0.9;
    for (const row of rawRows) {
      if (dMidY >= row.y0 - 2 && dMidY <= row.y1 + 2) {
        const d = Math.abs(dMidY - row.yMid);
        if (d < bestDist) {
          bestDist = d;
          bestRow = row;
        }
      }
    }
    if (bestRow) bestRow.dashes.push(dash);
  }
  for (const ext of extenders) {
    const eMidY = (ext.y0 + ext.y1) / 2;
    let bestRow = null;
    let bestDist = avgGap * 0.9;
    for (const row of rawRows) {
      if (eMidY >= row.y0 - 2 && eMidY <= row.y1 + 4) {
        const d = Math.abs(eMidY - row.yMid);
        if (d < bestDist) {
          bestDist = d;
          bestRow = row;
        }
      }
    }
    if (bestRow) bestRow.extenders.push(ext);
  }
  const intraSyllableGap = Math.max(3, Math.round(avgGap * 0.42));
  const outRows = [];
  for (const rr of rawRows) {
    const sortedX = [...rr.glyphs].sort((a, b) => a.x0 - b.x0);
    const mergedBoxes = [];
    let cur = null;
    for (const g of sortedX) {
      if (!cur) {
        cur = { ...g };
        continue;
      }
      const hasDashBetween = rr.dashes.some((d) => {
        const dm = (d.x0 + d.x1) / 2;
        return dm >= cur.x1 - 1 && dm <= g.x0 + 1;
      });
      if (!hasDashBetween && g.x0 - cur.x1 <= intraSyllableGap) {
        cur.x0 = Math.min(cur.x0, g.x0);
        cur.y0 = Math.min(cur.y0, g.y0);
        cur.x1 = Math.max(cur.x1, g.x1);
        cur.y1 = Math.max(cur.y1, g.y1);
        cur.inkCount += g.inkCount;
      } else {
        mergedBoxes.push(cur);
        cur = { ...g };
      }
    }
    if (cur) mergedBoxes.push(cur);
    const validBoxes = mergedBoxes.filter((b) => {
      const bw = b.x1 - b.x0 + 1;
      const bh = b.y1 - b.y0 + 1;
      if (b.inkCount < 5) return false;
      if (bw < Math.max(2, avgGap * 0.2) || bw > avgGap * 16) return false;
      if (bh < Math.max(4, avgGap * 0.34) || bh > avgGap * 3.2) return false;
      return true;
    });
    if (validBoxes.length === 0) continue;
    const tokens = validBoxes.map((box) => ({
      box,
      hasDashAfter: false,
      hasExtenderAfter: false
    }));
    for (const dash of rr.dashes) {
      const dMidX = (dash.x0 + dash.x1) / 2;
      for (let i = 0; i < tokens.length; i++) {
        const left = tokens[i];
        const right = i + 1 < tokens.length ? tokens[i + 1] : null;
        if (right && dMidX >= left.box.x1 - 2 && dMidX <= right.box.x0 + 2) {
          left.hasDashAfter = true;
          break;
        }
        if (dash.x0 >= left.box.x1 - 2 && dash.x0 - left.box.x1 <= avgGap * 2.5) {
          left.hasDashAfter = true;
          break;
        }
      }
    }
    for (const ext of rr.extenders) {
      for (let i = 0; i < tokens.length; i++) {
        const left = tokens[i];
        const right = i + 1 < tokens.length ? tokens[i + 1] : null;
        const maxRight = right ? right.box.x0 + 4 : Infinity;
        if (ext.x0 >= left.box.x1 - 2 && ext.x0 - left.box.x1 <= avgGap * 1.5 && ext.x1 <= maxRight) {
          left.hasExtenderAfter = true;
          break;
        }
      }
    }
    outRows.push({
      yMid: rr.yMid,
      y0: Math.min(...validBoxes.map((t) => t.y0)),
      y1: Math.max(...validBoxes.map((t) => t.y1)),
      rawGlyphCount: rr.glyphs.length,
      glyphs: validBoxes,
      dashes: rr.dashes,
      extenders: rr.extenders,
      tokens
    });
  }
  return outRows;
}
function renderCleanRowToPngBuffer(bin, width, height, row, avgGap) {
  const allBoxes = [...row.glyphs, ...row.dashes, ...row.extenders];
  if (allBoxes.length === 0) return null;
  const rx0 = Math.min(...allBoxes.map((b) => b.x0));
  const ry0 = Math.min(...allBoxes.map((b) => b.y0));
  const rx1 = Math.max(...allBoxes.map((b) => b.x1));
  const ry1 = Math.max(...allBoxes.map((b) => b.y1));
  const cw = rx1 - rx0 + 1;
  const ch = ry1 - ry0 + 1;
  if (cw <= 2 || ch <= 2) return null;
  const scale = Math.max(2, Math.min(4, Math.round(40 / Math.max(8, avgGap))));
  const pad = 16;
  const outW = (cw + pad * 2) * scale;
  const outH = (ch + pad * 2) * scale;
  const png = new import_pngjs5.PNG({ width: outW, height: outH });
  png.data.fill(255);
  const rowMask = new Uint8Array(cw * ch);
  for (const b of allBoxes) {
    for (let ay = b.y0; ay <= b.y1; ay++) {
      if (ay < 0 || ay >= height) continue;
      for (let ax = b.x0; ax <= b.x1; ax++) {
        if (ax < 0 || ax >= width) continue;
        if (bin[ay * width + ax] === 1) {
          rowMask[(ay - ry0) * cw + (ax - rx0)] = 1;
        }
      }
    }
  }
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      if (rowMask[y * cw + x] === 1) {
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const ox = (x + pad) * scale + dx;
            const oy = (y + pad) * scale + dy;
            const idx = (oy * outW + ox) * 4;
            png.data[idx] = 0;
            png.data[idx + 1] = 0;
            png.data[idx + 2] = 0;
            png.data[idx + 3] = 255;
          }
        }
      }
    }
  }
  return { buffer: import_pngjs5.PNG.sync.write(png), rowX0: rx0, scale, pad };
}
function cropTokenToPngBuffer(bin, width, height, box, pad = 14, scale = 3) {
  const cw = box.x1 - box.x0 + 1;
  const ch = box.y1 - box.y0 + 1;
  const outW = (cw + pad * 2) * scale;
  const outH = (ch + pad * 2) * scale;
  const png = new import_pngjs5.PNG({ width: outW, height: outH });
  png.data.fill(255);
  for (let y = 0; y < ch; y++) {
    const sy = box.y0 + y;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < cw; x++) {
      const sx = box.x0 + x;
      if (sx < 0 || sx >= width) continue;
      if (bin[sy * width + sx] === 1) {
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const ox = (x + pad) * scale + dx;
            const oy = (y + pad) * scale + dy;
            const idx = (oy * outW + ox) * 4;
            png.data[idx] = 0;
            png.data[idx + 1] = 0;
            png.data[idx + 2] = 0;
            png.data[idx + 3] = 255;
          }
        }
      }
    }
  }
  return import_pngjs5.PNG.sync.write(png);
}
function cleanSingleWordOcrArtifact(raw, box, avgGap) {
  const trimmed = normalizeLyricToken(raw);
  const bw = box.x1 - box.x0 + 1;
  const bh = box.y1 - box.y0 + 1;
  if (/^[©@0°]$/.test(trimmed) && bw <= avgGap * 1.15 && bh <= avgGap * 1.05) {
    return "o";
  }
  let out = trimmed.replace(/ı/g, "i").replace(/İ/g, "I").replace(/([A-Za-zÄÖÜäöüß])\]$/g, "$1l").replace(/[«»„“"<>~^*`]/g, "").trim();
  out = out.replace(/[^\wÄÖÜäöüß.,;:!?\-'’]+$/g, "");
  return out;
}
function isNonLyricNoiseToken(text) {
  const clean = text.trim();
  if (!clean) return true;
  if (!/[A-Za-zÄÖÜäöüß]/.test(clean)) return true;
  if (/^(?:pp+|mp|mf|ff+|sfz?|fz|rfz?|cresc\.?|dim\.?|rit\.?|accel\.?|fine|dc|ds|al)$/i.test(clean)) {
    return true;
  }
  return false;
}
async function detectLyricsForSystems(bin, width, height, systems, options = {}) {
  if (systems.length === 0) {
    return {
      lyrics: [],
      scannedClusters: 0,
      verseCount: 0,
      resolvedSearchBands: {}
    };
  }
  const safeLanguage = normalizeOcrLanguage(options.language);
  const deadlineMs = options.deadlineMs;
  const ordered = [...systems].sort(
    (a, b) => (a.leftTopY + a.rightTopY) / 2 - (b.leftTopY + b.rightTopY) / 2
  );
  const noteheads = options.noteheads ?? [];
  const rests = options.rests ?? [];
  const harmonies = options.harmonies ?? [];
  const resolvedSearchBands = {};
  const clustersBySystem = /* @__PURE__ */ new Map();
  let totalClusters = 0;
  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    const sys = ordered[sIdx];
    const nextSys = sIdx + 1 < ordered.length ? ordered[sIdx + 1] : null;
    const { band, clusters } = detectBandAndRowsForSystem(
      bin,
      width,
      height,
      sys,
      nextSys,
      noteheads,
      rests,
      harmonies,
      {
        clefs: options.clefs,
        keyBoxes: options.keyBoxes,
        timeSignature: options.timeSignature,
        timeSignatures: options.timeSignatures,
        barlines: options.barlines,
        beams: options.beams,
        arcs: options.arcs,
        chordSearchBands: options.chordSearchBands,
        manualBand: options.searchBands?.[sys.id]
      }
    );
    resolvedSearchBands[sys.id] = band;
    clustersBySystem.set(sys.id, clusters);
    totalClusters += clusters.length;
  }
  if (totalClusters === 0 || deadlineMs !== void 0 && Date.now() >= deadlineMs) {
    return {
      lyrics: [],
      scannedClusters: 0,
      verseCount: 0,
      resolvedSearchBands
    };
  }
  const worker = await getSharedOcrWorker(safeLanguage, { logTag: "lyric-ocr" });
  if (!worker) {
    return {
      lyrics: [],
      scannedClusters: 0,
      verseCount: 0,
      resolvedSearchBands
    };
  }
  const tesseract = await import("tesseract.js");
  await worker.configure({
    tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_LINE),
    preserve_interword_spaces: "0",
    tessedit_char_whitelist: ""
  });
  const lyrics = [];
  let scannedClusters = 0;
  let totalRescues = 0;
  let maxVerseSeen = 0;
  for (let sIdx = 0; sIdx < ordered.length; sIdx++) {
    if (deadlineMs !== void 0 && Date.now() >= deadlineMs) break;
    const sys = ordered[sIdx];
    const avgGap = getSystemAvgGap2(sys);
    const band = resolvedSearchBands[sys.id];
    const clusters = clustersBySystem.get(sys.id) ?? [];
    if (!band || band.bottomY <= band.topY + 6 || clusters.length === 0) continue;
    const slots = getLyricNoteSlotsForSystem(sys.id, noteheads, avgGap);
    const bandRows = band.rows ?? [];
    let autoVerseCursor = 1;
    for (let rIdx = 0; rIdx < clusters.length; rIdx++) {
      if (deadlineMs !== void 0 && Date.now() >= deadlineMs) break;
      const row = clusters[rIdx];
      let rowRescues = 0;
      const matchedBandRow = bandRows.find((rb) => row.yMid >= rb.yTop - 4 && row.yMid <= rb.yBottom + 4) ?? bandRows[rIdx];
      const rowId = matchedBandRow?.id ?? `lrow-${sys.id}-${rIdx + 1}`;
      let rowVerses = matchedBandRow?.verses && matchedBandRow.verses.length > 0 ? [...matchedBandRow.verses] : [autoVerseCursor];
      const rowRepeats = matchedBandRow?.repeats ? [...matchedBandRow.repeats] : [];
      let rowVerse = rowVerses[0] ?? autoVerseCursor;
      const rowItems = [];
      const lineWords = [];
      const lineRender = renderCleanRowToPngBuffer(bin, width, height, row, avgGap);
      if (lineRender) {
        try {
          await worker.configure({
            tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_LINE),
            preserve_interword_spaces: "0",
            tessedit_char_whitelist: ""
          });
          const remainingMs = deadlineMs !== void 0 ? Math.max(1500, Math.min(8e3, deadlineMs - Date.now())) : 8e3;
          const lineRes = await worker.recognize(
            lineRender.buffer,
            {},
            { blocks: true },
            remainingMs
          );
          for (const blk of lineRes.data.blocks ?? []) {
            for (const par of blk.paragraphs ?? []) {
              for (const ln of par.lines ?? []) {
                for (const w of ln.words ?? []) {
                  const wText = normalizeLyricToken(w.text ?? "");
                  if (!wText || !w.bbox) continue;
                  lineWords.push({
                    text: wText,
                    conf: Number(w.confidence ?? 0),
                    x0: Math.round(w.bbox.x0 / lineRender.scale - lineRender.pad + lineRender.rowX0),
                    x1: Math.round(w.bbox.x1 / lineRender.scale - lineRender.pad + lineRender.rowX0)
                  });
                }
              }
            }
          }
        } catch {
        }
      }
      lineWords.sort((a, b) => a.x0 - b.x0);
      for (const lw of lineWords) {
        if (/^-+$/.test(lw.text)) {
          const wMidX = (lw.x0 + lw.x1) / 2;
          for (let ti = 0; ti < row.tokens.length; ti++) {
            const left = row.tokens[ti];
            const right = ti + 1 < row.tokens.length ? row.tokens[ti + 1] : null;
            if (wMidX >= left.box.x1 - 3 && (!right || wMidX <= right.box.x0 + 3) && lw.x0 - left.box.x1 <= avgGap * 2.5) {
              left.hasDashAfter = true;
              break;
            }
          }
        }
      }
      const usedTokenIndices = /* @__PURE__ */ new Set();
      const candidates = [];
      const nonDashLineWords = lineWords.filter((lw) => !/^-+$/.test(lw.text));
      for (const lw of nonDashLineWords) {
        const parts = splitLyricTextIntoSyllables(lw.text);
        if (parts.length === 0) continue;
        const overlappingTokIdxs = [];
        for (let ti = 0; ti < row.tokens.length; ti++) {
          if (usedTokenIndices.has(ti)) continue;
          const tok = row.tokens[ti];
          const overlap = Math.min(lw.x1, tok.box.x1 + 2) - Math.max(lw.x0, tok.box.x0 - 2);
          if (overlap >= Math.min(4, (tok.box.x1 - tok.box.x0 + 1) * 0.35)) {
            overlappingTokIdxs.push(ti);
          }
        }
        const totalChars = Math.max(
          1,
          parts.reduce((acc, p) => acc + Math.max(1, p.text.length), 0)
        );
        const wordSpan = Math.max(parts.length * 8, lw.x1 - lw.x0);
        let cursorX = lw.x0;
        const partSpans = parts.map((p) => {
          const share = Math.max(1, p.text.length) / totalChars;
          const pw = Math.max(6, wordSpan * share);
          const x0 = Math.round(cursorX);
          const x1 = Math.round(cursorX + pw);
          cursorX += pw;
          return { x0, x1 };
        });
        if (parts.length === overlappingTokIdxs.length) {
          for (let pi = 0; pi < parts.length; pi++) {
            const ti = overlappingTokIdxs[pi];
            const tok = row.tokens[ti];
            usedTokenIndices.add(ti);
            candidates.push({
              text: parts[pi].text,
              hasTrailingDash: parts[pi].hasTrailingDash || tok.hasDashAfter,
              extend: parts[pi].extend || tok.hasExtenderAfter,
              conf: lw.conf,
              x0: tok.box.x0,
              x1: tok.box.x1,
              y0: tok.box.y0,
              y1: tok.box.y1,
              tokIdx: ti
            });
          }
        } else if (overlappingTokIdxs.length > 0) {
          let tokCursor = 0;
          for (let pi = 0; pi < parts.length; pi++) {
            const remainingParts = parts.length - pi - 1;
            const maxTokCursor = overlappingTokIdxs.length - remainingParts;
            let chosenCursor = -1;
            if (tokCursor < overlappingTokIdxs.length) {
              const partMid = (partSpans[pi].x0 + partSpans[pi].x1) / 2;
              const upperBound = Math.max(tokCursor + 1, maxTokCursor);
              let bestDist = Infinity;
              for (let c = tokCursor; c < upperBound; c++) {
                const t = row.tokens[overlappingTokIdxs[c]];
                const tMid = (t.box.x0 + t.box.x1) / 2;
                const d = Math.abs(tMid - partMid);
                if (d < bestDist) {
                  bestDist = d;
                  chosenCursor = c;
                }
              }
            }
            if (chosenCursor >= 0) {
              const ti = overlappingTokIdxs[chosenCursor];
              const tok = row.tokens[ti];
              usedTokenIndices.add(ti);
              tokCursor = chosenCursor + 1;
              candidates.push({
                text: parts[pi].text,
                hasTrailingDash: parts[pi].hasTrailingDash || tok.hasDashAfter,
                extend: parts[pi].extend || tok.hasExtenderAfter,
                conf: lw.conf,
                x0: tok.box.x0,
                x1: tok.box.x1,
                y0: tok.box.y0,
                y1: tok.box.y1,
                tokIdx: ti
              });
            } else {
              candidates.push({
                text: parts[pi].text,
                hasTrailingDash: parts[pi].hasTrailingDash,
                extend: parts[pi].extend,
                conf: lw.conf,
                x0: partSpans[pi].x0,
                x1: partSpans[pi].x1,
                y0: row.y0,
                y1: row.y1,
                tokIdx: null
              });
            }
          }
        } else {
          for (let pi = 0; pi < parts.length; pi++) {
            candidates.push({
              text: parts[pi].text,
              hasTrailingDash: parts[pi].hasTrailingDash,
              extend: parts[pi].extend,
              conf: lw.conf,
              x0: partSpans[pi].x0,
              x1: partSpans[pi].x1,
              y0: row.y0,
              y1: row.y1,
              tokIdx: null
            });
          }
        }
      }
      for (let tIdx = 0; tIdx < row.tokens.length; tIdx++) {
        if (usedTokenIndices.has(tIdx)) continue;
        if (rowRescues >= MAX_LYRIC_RESCUES_PER_ROW || totalRescues >= MAX_LYRIC_TOTAL_RESCUES || deadlineMs !== void 0 && Date.now() >= deadlineMs) {
          break;
        }
        const tok = row.tokens[tIdx];
        scannedClusters++;
        rowRescues++;
        totalRescues++;
        try {
          const bh = tok.box.y1 - tok.box.y0 + 1;
          const rescueScale = Math.max(2, Math.min(4, Math.round(42 / Math.max(6, bh))));
          await worker.configure({
            tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_WORD),
            preserve_interword_spaces: "0",
            tessedit_char_whitelist: ""
          });
          const wordPng = cropTokenToPngBuffer(bin, width, height, tok.box, 14, rescueScale);
          const remainingMs = deadlineMs !== void 0 ? Math.max(1500, Math.min(5e3, deadlineMs - Date.now())) : 5e3;
          const wordRes = await worker.recognize(wordPng, void 0, void 0, remainingMs);
          const wordConf = Number(wordRes.data.confidence ?? 0);
          const cleaned = cleanSingleWordOcrArtifact(
            wordRes.data.text ?? "",
            tok.box,
            avgGap
          );
          const parts = splitLyricTextIntoSyllables(cleaned);
          const firstPart = parts[0];
          const usable = Boolean(firstPart) && (/^\d+[.):]$/.test(firstPart.text) || !isNonLyricNoiseToken(firstPart.text));
          if (usable && wordConf >= 18) {
            usedTokenIndices.add(tIdx);
            candidates.push({
              text: firstPart.text,
              hasTrailingDash: firstPart.hasTrailingDash || tok.hasDashAfter,
              extend: firstPart.extend || tok.hasExtenderAfter,
              conf: wordConf,
              x0: tok.box.x0,
              x1: tok.box.x1,
              y0: tok.box.y0,
              y1: tok.box.y1,
              tokIdx: tIdx
            });
          }
        } catch {
        }
      }
      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = candidates[ci];
        scannedClusters++;
        const cleanedLineText = cleanSingleWordOcrArtifact(
          cand.text,
          { x0: cand.x0, y0: cand.y0, x1: cand.x1, y1: cand.y1, inkCount: 0 },
          avgGap
        );
        cand.text = cleanedLineText;
        const needsRescue = cand.tokIdx !== null && (!cand.text || cand.conf < 52 || !/^\d+[.):]$/.test(cand.text) && isNonLyricNoiseToken(cand.text));
        if (!needsRescue || cand.tokIdx === null) continue;
        if (rowRescues >= MAX_LYRIC_RESCUES_PER_ROW || totalRescues >= MAX_LYRIC_TOTAL_RESCUES || deadlineMs !== void 0 && Date.now() >= deadlineMs) {
          continue;
        }
        rowRescues++;
        totalRescues++;
        try {
          const tok = row.tokens[cand.tokIdx];
          const bh = tok.box.y1 - tok.box.y0 + 1;
          const rescueScale = Math.max(2, Math.min(4, Math.round(42 / Math.max(6, bh))));
          await worker.configure({
            tessedit_pageseg_mode: String(tesseract.PSM.SINGLE_WORD),
            preserve_interword_spaces: "0",
            tessedit_char_whitelist: ""
          });
          const wordPng = cropTokenToPngBuffer(bin, width, height, tok.box, 14, rescueScale);
          const remainingMs = deadlineMs !== void 0 ? Math.max(1500, Math.min(5e3, deadlineMs - Date.now())) : 5e3;
          const wordRes = await worker.recognize(wordPng, void 0, void 0, remainingMs);
          const wordConf = Number(wordRes.data.confidence ?? 0);
          const wordCleaned = cleanSingleWordOcrArtifact(wordRes.data.text ?? "", tok.box, avgGap);
          const wordParts = splitLyricTextIntoSyllables(wordCleaned);
          const firstWordPart = wordParts[0];
          const lineUsable = Boolean(cand.text) && (/^\d+[.):]$/.test(cand.text) || !isNonLyricNoiseToken(cand.text));
          const wordUsable = Boolean(firstWordPart) && (/^\d+[.):]$/.test(firstWordPart.text) || !isNonLyricNoiseToken(firstWordPart.text));
          if (wordUsable && (!lineUsable || wordConf >= cand.conf)) {
            cand.text = firstWordPart.text;
            cand.hasTrailingDash = cand.hasTrailingDash || firstWordPart.hasTrailingDash || tok.hasDashAfter;
            cand.extend = cand.extend || firstWordPart.extend || tok.hasExtenderAfter;
            cand.conf = wordConf;
          }
        } catch {
        }
      }
      candidates.sort((a, b) => a.x0 - b.x0);
      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = candidates[ci];
        let text = cand.text.trim();
        if (!text || cand.conf < 18) continue;
        const verseTagMatch = text.match(/^(\d+)[.):]$/);
        if (rowItems.length === 0 && ci <= 1 && verseTagMatch) {
          const vNum = Number.parseInt(verseTagMatch[1], 10);
          if (Number.isFinite(vNum) && vNum >= 1 && vNum <= 16) {
            rowVerse = vNum;
            rowVerses = [vNum];
            continue;
          }
        }
        if (rowItems.length === 0 && ci <= 1) {
          const attachedVerse = text.match(/^(\d+)[.):]\s*(.+)$/);
          if (attachedVerse) {
            const vNum = Number.parseInt(attachedVerse[1], 10);
            if (Number.isFinite(vNum) && vNum >= 1 && vNum <= 16) {
              rowVerse = vNum;
              rowVerses = [vNum];
              text = attachedVerse[2].trim();
            }
          }
        }
        const hasTrailingDash = cand.hasTrailingDash || text.endsWith("-");
        const hasExtender = cand.extend || text.endsWith("_");
        const coreText = text.replace(/^[-_]+/, "").replace(/[-_]+$/, "").trim();
        if (isNonLyricNoiseToken(coreText)) continue;
        const syllabic = hasTrailingDash ? "begin" : "single";
        rowItems.push({
          id: `lyr-${sys.id}-v${rowVerse}-${rIdx}-${ci}-${cand.x0}`,
          systemId: sys.id,
          rowId,
          verse: rowVerse,
          verses: rowVerses,
          repeats: rowRepeats.length > 0 ? rowRepeats : void 0,
          rowLabel: formatLyricRowLabel(rowVerses, rowRepeats, matchedBandRow?.label),
          x: cand.x0,
          y: cand.y0,
          width: Math.max(12, cand.x1 - cand.x0),
          height: Math.max(12, cand.y1 - cand.y0),
          rawText: formatLyricRawText(coreText, syllabic, hasExtender),
          displayText: formatLyricDisplayText(coreText, syllabic, hasExtender),
          syllabic,
          text: coreText,
          extend: hasExtender || void 0,
          anchorNoteId: void 0,
          confidence: Math.round(cand.conf),
          source: "ocr"
        });
      }
      if (rowItems.length > 0 && slots.length > 0) {
        rowItems.sort((a, b) => a.x - b.x);
        const usedSlotIndices = /* @__PURE__ */ new Set();
        let minSlotIdx = 0;
        for (const item of rowItems) {
          const cx = item.x + item.width / 2;
          let bestIdx = -1;
          let bestDist = avgGap * 6;
          for (let si = minSlotIdx; si < slots.length; si++) {
            if (usedSlotIndices.has(si)) continue;
            const d = Math.abs(slots[si].x - cx);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = si;
            }
          }
          if (bestIdx < 0) {
            for (let si = 0; si < minSlotIdx; si++) {
              if (usedSlotIndices.has(si)) continue;
              const d = Math.abs(slots[si].x - cx);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = si;
              }
            }
          }
          if (bestIdx >= 0) {
            usedSlotIndices.add(bestIdx);
            item.anchorNoteId = slots[bestIdx].anchorNoteId;
            if (bestIdx >= minSlotIdx) minSlotIdx = bestIdx + 1;
          }
        }
      }
      if (rowItems.length > 0) {
        const avgRowConf = rowItems.reduce((s, it) => s + (it.confidence ?? 0), 0) / rowItems.length;
        const maxWordLen = Math.max(...rowItems.map((it) => it.text.length));
        const bottomY = Math.max(sys.leftBottomY, sys.rightBottomY);
        const isTopNoiseRow = row.yMid < bottomY + avgGap * 3.6 && rowItems.length <= 3 && maxWordLen <= 2 && avgRowConf < 65;
        if (isTopNoiseRow) {
          if (band.rows) {
            band.rows = band.rows.filter((rb) => rb.id !== rowId);
            if (band.rows.length > 0) {
              band.topY = Math.max(band.topY, band.rows[0].yTop - 2);
            }
          }
          continue;
        }
        if (matchedBandRow && matchedBandRow.verses.length <= 1) {
          matchedBandRow.verses = rowVerses;
        }
        const rowLabel = formatLyricRowLabel(rowVerses, rowRepeats, matchedBandRow?.label);
        const resolved = resolveRowSyllabics(rowItems);
        for (const item of resolved) {
          item.verse = rowVerse;
          item.verses = rowVerses;
          item.repeats = rowRepeats.length > 0 ? rowRepeats : void 0;
          item.rowLabel = rowLabel;
          lyrics.push(item);
        }
        if (rowVerse > maxVerseSeen) maxVerseSeen = rowVerse;
        autoVerseCursor = Math.max(autoVerseCursor + 1, rowVerse + 1);
      }
    }
  }
  return {
    lyrics,
    scannedClusters,
    verseCount: maxVerseSeen,
    resolvedSearchBands
  };
}

// src/plugin/omrBridgeCli.ts
var execFileAsync = promisify(execFile);
var MAX_INPUT_FILE_BYTES = 50 * 1024 * 1024;
var MAX_MUSICXML_BYTES = 20 * 1024 * 1024;
var MAX_RUNTIME_CONFIG_BYTES = 16 * 1024;
var MAX_MANIFEST_BYTES = 64 * 1024;
var MAX_IMAGE_DIM_PX = 12e3;
var MAX_IMAGE_PIXELS3 = 4e7;
var STALE_OUT_DIR_MS = 5 * 60 * 1e3;
var DEFAULT_DPI = 300;
var OCR_BUDGET_MS = 55e3;
var ALLOWED_EXTENSIONS = /* @__PURE__ */ new Set([".png", ".jpg", ".jpeg", ".pdf"]);
var ALLOWED_CLEF_HINTS = /* @__PURE__ */ new Set(["auto", "treble", "bass", "alto"]);
var MIME_MAP = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg"
};
function normalizeUiLanguage(raw) {
  return raw === "de" ? "de" : "en";
}
function getScriptDir() {
  if (process.argv[1]) {
    try {
      return path2.dirname(path2.resolve(process.argv[1]));
    } catch {
    }
  }
  return process.cwd();
}
function writeJsonAndExit(payload, exitCode) {
  process.stdout.write(`${JSON.stringify(payload)}
`);
  process.exit(exitCode);
}
function clampDpi(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(600, Math.max(72, Math.round(num)));
}
function clampPage(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.min(9999, Math.max(1, Math.round(num)));
}
function isSafeAbsoluteOrLocalPath(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;
  if (trimmed.startsWith("-")) return false;
  if (/(?:^|[\\/])\.\.(?:$|[\\/])/.test(trimmed)) return false;
  return true;
}
function isInsideDir(targetPath, baseDir) {
  const normTarget = path2.resolve(targetPath).replace(/\\/g, "/").toLowerCase();
  const normBase = path2.resolve(baseDir).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return normTarget === normBase || normTarget.startsWith(`${normBase}/`);
}
function isAllowedBinaryPath(candidate, scriptDir) {
  if (!isSafeAbsoluteOrLocalPath(candidate)) return false;
  const normLower = path2.resolve(candidate).replace(/\\/g, "/").toLowerCase();
  if (/\/(downloads|temp|tmp)\//.test(normLower)) return false;
  const allowedRoots = [scriptDir];
  if (process.platform === "win32") {
    if (process.env.LOCALAPPDATA) {
      allowedRoots.push(path2.join(process.env.LOCALAPPDATA, "Programs"));
      allowedRoots.push(path2.join(process.env.LOCALAPPDATA, "Microsoft", "WinGet", "Packages"));
      allowedRoots.push(path2.join(process.env.LOCALAPPDATA, "ScoreBridgeOMR"));
    }
    if (process.env.ProgramFiles) allowedRoots.push(process.env.ProgramFiles);
    if (process.env["ProgramFiles(x86)"]) allowedRoots.push(process.env["ProgramFiles(x86)"]);
    allowedRoots.push("C:\\Program Files");
    allowedRoots.push("C:\\Program Files (x86)");
  } else {
    allowedRoots.push("/usr", "/opt", "/bin", "/sbin");
  }
  return allowedRoots.some((root) => isInsideDir(candidate, root));
}
function resolvePrivateTempRoot(scriptDir, runtimeCfg) {
  const candidates = [];
  if (runtimeCfg.tempRoot && isSafeAbsoluteOrLocalPath(runtimeCfg.tempRoot)) {
    const normLower = path2.resolve(runtimeCfg.tempRoot).replace(/\\/g, "/").toLowerCase();
    if (!/\/downloads\//.test(normLower)) {
      candidates.push(path2.resolve(runtimeCfg.tempRoot));
    }
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    candidates.push(path2.join(process.env.LOCALAPPDATA, "ScoreBridgeOMR", "tmp"));
  } else {
    candidates.push(path2.join(os2.tmpdir(), "scorebridge-omr-tmp"));
  }
  candidates.push(path2.join(scriptDir, "tmp"));
  for (const dir of candidates) {
    try {
      fs2.mkdirSync(dir, { recursive: true, mode: 448 });
      try {
        fs2.chmodSync(dir, 448);
      } catch {
      }
      const stat = fs2.lstatSync(dir);
      if (stat.isDirectory() && !stat.isSymbolicLink()) {
        return dir;
      }
    } catch {
    }
  }
  return os2.tmpdir();
}
function loadRuntimeConfig(scriptDir) {
  const cfgPath = path2.join(scriptDir, "runtime-config.json");
  try {
    const stat = fs2.lstatSync(cfgPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_RUNTIME_CONFIG_BYTES) {
      return {};
    }
    const parsed = JSON.parse(
      fs2.readFileSync(cfgPath, "utf-8").replace(/^\uFEFF/, "")
    );
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const cfg = {};
    if (isSafeAbsoluteOrLocalPath(parsed.nodePath) && isAllowedBinaryPath(parsed.nodePath, scriptDir)) {
      cfg.nodePath = parsed.nodePath.trim();
    }
    if (isSafeAbsoluteOrLocalPath(parsed.popplerPath) && isAllowedBinaryPath(parsed.popplerPath, scriptDir)) {
      cfg.popplerPath = parsed.popplerPath.trim();
    }
    if (isSafeAbsoluteOrLocalPath(parsed.tessdataDir)) {
      cfg.tessdataDir = parsed.tessdataDir.trim();
    }
    if (isSafeAbsoluteOrLocalPath(parsed.tempRoot)) {
      cfg.tempRoot = parsed.tempRoot.trim();
    }
    if (parsed.defaultLyricLang !== void 0) {
      cfg.defaultLyricLang = normalizeOcrLanguage(parsed.defaultLyricLang);
    }
    if (parsed.uiLanguage !== void 0) {
      cfg.uiLanguage = normalizeUiLanguage(parsed.uiLanguage);
    }
    return cfg;
  } catch {
    return {};
  }
}
function saveRuntimeUiLanguage(scriptDir, nextLang) {
  const cfgPath = path2.join(scriptDir, "runtime-config.json");
  const existing = {};
  try {
    const stat = fs2.lstatSync(cfgPath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error("runtime-config.json is not a regular file.");
    }
    if (stat.size > MAX_RUNTIME_CONFIG_BYTES) {
      throw new Error("runtime-config.json exceeds size limit.");
    }
    const parsed = JSON.parse(
      fs2.readFileSync(cfgPath, "utf-8").replace(/^\uFEFF/, "")
    );
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
        existing[k] = v;
      }
    }
  } catch (err) {
    if (err?.code !== "ENOENT") {
      throw err;
    }
  }
  existing.uiLanguage = nextLang;
  const serialized = `${JSON.stringify(existing, null, 2)}
`;
  if (Buffer.byteLength(serialized, "utf-8") > MAX_RUNTIME_CONFIG_BYTES) {
    throw new Error("runtime-config.json exceeds size limit.");
  }
  const tmpPath = path2.join(
    scriptDir,
    `runtime-config.${crypto2.randomBytes(6).toString("hex")}.tmp`
  );
  try {
    fs2.writeFileSync(tmpPath, serialized, { encoding: "utf-8", mode: 384, flag: "wx" });
    fs2.renameSync(tmpPath, cfgPath);
  } catch (err) {
    try {
      fs2.unlinkSync(tmpPath);
    } catch {
    }
    throw err;
  }
}
function parseCliArgs(argv, runtimeCfg) {
  const opts = {
    check: false,
    cleanup: "",
    setUiLang: "",
    input: "",
    clef: "auto",
    dpi: DEFAULT_DPI,
    page: 1,
    quantize: true,
    dynamics: true,
    ocr: true,
    lyricLang: runtimeCfg.defaultLyricLang ?? "deu+eng"
  };
  for (const arg of argv) {
    if (arg === "--check") {
      opts.check = true;
    } else if (arg.startsWith("--cleanup=")) {
      const val = arg.slice("--cleanup=".length);
      if (val.length <= 4096) opts.cleanup = val;
    } else if (arg.startsWith("--set-ui-lang=")) {
      const val = arg.slice("--set-ui-lang=".length).trim().toLowerCase();
      if (val !== "en" && val !== "de") {
        throw new Error("Invalid UI language (allowed: en, de).");
      }
      opts.setUiLang = val;
    } else if (arg.startsWith("--input=")) {
      const val = arg.slice("--input=".length);
      if (val.length > 4096) {
        throw new Error("Dateipfad ist zu lang (max. 4096 Zeichen).");
      }
      opts.input = val;
    } else if (arg.startsWith("--clef=")) {
      const value = arg.slice("--clef=".length);
      opts.clef = ALLOWED_CLEF_HINTS.has(value) ? value : "auto";
    } else if (arg.startsWith("--dpi=")) {
      opts.dpi = clampDpi(arg.slice("--dpi=".length), DEFAULT_DPI);
    } else if (arg.startsWith("--page=")) {
      opts.page = clampPage(arg.slice("--page=".length));
    } else if (arg.startsWith("--quantize=")) {
      opts.quantize = arg.slice("--quantize=".length) === "true";
    } else if (arg.startsWith("--dynamics=")) {
      opts.dynamics = arg.slice("--dynamics=".length) === "true";
    } else if (arg.startsWith("--ocr=")) {
      opts.ocr = arg.slice("--ocr=".length) !== "false";
    } else if (arg.startsWith("--lyric-lang=")) {
      opts.lyricLang = normalizeOcrLanguage(arg.slice("--lyric-lang=".length));
    }
  }
  return opts;
}
function isRegularFile(filePath) {
  try {
    const stat = fs2.statSync(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}
function isValidPopplerExe(filePath) {
  const base = path2.basename(filePath).toLowerCase();
  return (base === "pdftoppm" || base === "pdftoppm.exe") && isRegularFile(filePath);
}
function resolvePopplerBinary(scriptDir, runtimeCfg) {
  const candidates = [];
  const pushFromDir = (dir) => {
    if (!dir || !isSafeAbsoluteOrLocalPath(dir)) return;
    candidates.push(path2.join(dir, "pdftoppm.exe"));
    candidates.push(path2.join(dir, "pdftoppm"));
    candidates.push(path2.join(dir, "bin", "pdftoppm.exe"));
    candidates.push(path2.join(dir, "bin", "pdftoppm"));
    candidates.push(path2.join(dir, "Library", "bin", "pdftoppm.exe"));
  };
  if (runtimeCfg.popplerPath) {
    if (isValidPopplerExe(runtimeCfg.popplerPath)) {
      return runtimeCfg.popplerPath;
    }
    pushFromDir(runtimeCfg.popplerPath);
  }
  if (process.env.SCOREBRIDGE_POPPLER_DIR && isAllowedBinaryPath(process.env.SCOREBRIDGE_POPPLER_DIR, scriptDir)) {
    pushFromDir(process.env.SCOREBRIDGE_POPPLER_DIR);
  }
  pushFromDir(path2.join(scriptDir, "poppler"));
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      pushFromDir(path2.join(localAppData, "Programs", "poppler"));
      pushFromDir(path2.join(localAppData, "poppler"));
      const wingetRoot = path2.join(localAppData, "Microsoft", "WinGet", "Packages");
      try {
        for (const pkg of fs2.readdirSync(wingetRoot)) {
          if (!/^oschwartz10612\.Poppler/i.test(pkg)) continue;
          const pkgPath = path2.join(wingetRoot, pkg);
          pushFromDir(pkgPath);
          try {
            for (const sub of fs2.readdirSync(pkgPath)) {
              if (/^poppler-/i.test(sub)) {
                pushFromDir(path2.join(pkgPath, sub));
              }
            }
          } catch {
          }
        }
      } catch {
      }
    }
    pushFromDir("C:\\Program Files\\poppler");
  }
  for (const candidate of candidates) {
    if (isValidPopplerExe(candidate)) return candidate;
  }
  return "pdftoppm";
}
function getMinimalPopplerEnv() {
  if (process.platform === "win32") {
    return {
      PATH: process.env.PATH ?? "",
      SystemRoot: process.env.SystemRoot ?? "C:\\Windows",
      WINDIR: process.env.WINDIR ?? "C:\\Windows",
      TEMP: process.env.TEMP ?? "",
      TMP: process.env.TMP ?? "",
      LOCALAPPDATA: process.env.LOCALAPPDATA ?? ""
    };
  }
  return {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: process.env.HOME ?? "",
    TMPDIR: process.env.TMPDIR ?? "/tmp"
  };
}
function makePrivateTempDir(tempRoot, prefix) {
  const dir = fs2.mkdtempSync(path2.join(tempRoot, prefix));
  try {
    fs2.chmodSync(dir, 448);
  } catch {
  }
  return dir;
}
function cleanupStaleOutputDirs(tempRoot) {
  const roots = tempRoot === os2.tmpdir() ? [tempRoot] : [tempRoot, os2.tmpdir()];
  const myUid = typeof process.getuid === "function" ? process.getuid() : null;
  const now = Date.now();
  for (const root of roots) {
    try {
      for (const entry of fs2.readdirSync(root)) {
        if (!/^scorebridge-out-[A-Za-z0-9]{6,}$/.test(entry)) continue;
        const fullPath = path2.join(root, entry);
        try {
          const stat = fs2.lstatSync(fullPath);
          if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
          if (myUid !== null && stat.uid !== myUid) continue;
          if (now - stat.mtimeMs > STALE_OUT_DIR_MS) {
            fs2.rmSync(fullPath, { recursive: true, force: true });
          }
        } catch {
        }
      }
    } catch {
    }
  }
}
function cleanupSingleOutputXml(xmlPath, tempRoot) {
  if (!isSafeAbsoluteOrLocalPath(xmlPath)) return false;
  const resolvedXml = path2.resolve(xmlPath);
  const outDir = path2.dirname(resolvedXml);
  if (path2.basename(resolvedXml).toLowerCase() !== "score.musicxml") return false;
  if (!/^scorebridge-out-[A-Za-z0-9]{6,}$/.test(path2.basename(outDir))) return false;
  const allowedParent = isInsideDir(outDir, tempRoot) || isInsideDir(outDir, os2.tmpdir());
  if (!allowedParent) return false;
  try {
    const stat = fs2.lstatSync(outDir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return false;
    const myUid = typeof process.getuid === "function" ? process.getuid() : null;
    if (myUid !== null && stat.uid !== myUid) return false;
    fs2.rmSync(outDir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}
function assertMagicBytes(filePath, ext) {
  const fd = fs2.openSync(filePath, "r");
  try {
    const header = Buffer.alloc(8);
    const bytesRead = fs2.readSync(fd, header, 0, 8, 0);
    if (ext === ".pdf") {
      const isPdf = bytesRead >= 5 && header[0] === 37 && // %
      header[1] === 80 && // P
      header[2] === 68 && // D
      header[3] === 70 && // F
      header[4] === 45;
      if (!isPdf) {
        throw new Error("Ung\xFCltiger Dateiinhalt: Datei ist keine g\xFCltige PDF-Datei (%PDF- Signatur fehlt).");
      }
    } else if (ext === ".png") {
      const pngSig = [137, 80, 78, 71, 13, 10, 26, 10];
      const isPng = bytesRead >= 8 && pngSig.every((b, idx) => header[idx] === b);
      if (!isPng) {
        throw new Error("Ung\xFCltiger Dateiinhalt: Datei ist keine g\xFCltige PNG-Datei.");
      }
    } else if (ext === ".jpg" || ext === ".jpeg") {
      const isJpeg = bytesRead >= 3 && header[0] === 255 && header[1] === 216 && header[2] === 255;
      if (!isJpeg) {
        throw new Error("Ung\xFCltiger Dateiinhalt: Datei ist keine g\xFCltige JPEG-Datei.");
      }
    }
  } finally {
    fs2.closeSync(fd);
  }
}
function assertSafeRasterPngDimensions(buffer) {
  if (buffer.length < 24 || buffer.length > MAX_INPUT_FILE_BYTES) {
    throw new Error("Gerasterte Bilddatei liegt au\xDFerhalb des erlaubten Gr\xF6\xDFenlimits.");
  }
  const pngSig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!pngSig.every((b, idx) => buffer[idx] === b)) {
    throw new Error("Gerasterte PDF-Ausgabe ist kein g\xFCltiges PNG.");
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width === 0 || height === 0 || width > MAX_IMAGE_DIM_PX || height > MAX_IMAGE_DIM_PX || width * height > MAX_IMAGE_PIXELS3) {
    throw new Error(`Gerastertes PDF \xFCberschreitet zul\xE4ssige Abmessungen (${width}\xD7${height} px).`);
  }
}
function verifyManifestSha256(scriptDir) {
  const manifestPath = path2.join(scriptDir, "manifest.sha256");
  try {
    const stat = fs2.lstatSync(manifestPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_MANIFEST_BYTES) {
      return { checked: false, ok: true, files: 0, mismatches: [] };
    }
    const lines = fs2.readFileSync(manifestPath, "utf-8").replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith("#"));
    const mismatches = [];
    let checkedFiles = 0;
    for (const line of lines) {
      const m = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line);
      if (!m) continue;
      const expected = m[1].toLowerCase();
      const rel = m[2].trim();
      if (!isSafeAbsoluteOrLocalPath(rel) || path2.isAbsolute(rel)) continue;
      const fullPath = path2.resolve(scriptDir, rel);
      if (!isInsideDir(fullPath, scriptDir)) continue;
      checkedFiles++;
      try {
        const fileBuf = fs2.readFileSync(fullPath);
        const actual = crypto2.createHash("sha256").update(fileBuf).digest("hex").toLowerCase();
        if (actual !== expected) mismatches.push(rel);
      } catch {
        mismatches.push(rel);
      }
    }
    return {
      checked: checkedFiles > 0,
      ok: mismatches.length === 0,
      files: checkedFiles,
      mismatches
    };
  } catch {
    return { checked: false, ok: true, files: 0, mismatches: [] };
  }
}
function validateLocalInputFile(rawPath) {
  if (typeof rawPath !== "string" || rawPath.trim().length === 0) {
    throw new Error("Keine Eingabedatei \xFCbergeben (--input=...).");
  }
  if (/[\u0000-\u001F\u007F]/.test(rawPath)) {
    throw new Error("Dateipfad enth\xE4lt unzul\xE4ssige Steuerzeichen.");
  }
  if (rawPath.trim().startsWith("-")) {
    throw new Error('Dateipfad darf nicht mit "-" beginnen.');
  }
  const resolved = path2.resolve(rawPath.trim());
  const ext = path2.extname(resolved).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Dateityp ${ext || "(ohne Endung)"} ist nicht erlaubt.`);
  }
  if (!fs2.existsSync(resolved)) {
    throw new Error("Lokale Eingabedatei nicht gefunden.");
  }
  const realPath = fs2.realpathSync(resolved);
  const realExt = path2.extname(realPath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(realExt)) {
    throw new Error(`Aufgel\xF6ster Dateityp ${realExt || "(ohne Endung)"} ist nicht erlaubt.`);
  }
  const stat = fs2.statSync(realPath);
  if (!stat.isFile()) {
    throw new Error("Der angegebene Pfad ist keine regul\xE4re Datei.");
  }
  if (stat.size <= 0 || stat.size > MAX_INPUT_FILE_BYTES) {
    throw new Error("Dateigr\xF6\xDFe liegt au\xDFerhalb des erlaubten Bereichs (max. 50 MB).");
  }
  assertMagicBytes(realPath, realExt);
  return { realPath, ext: realExt };
}
function writePrivateMusicXml(musicXml, tempRoot) {
  if (typeof musicXml !== "string" || musicXml.length === 0 || Buffer.byteLength(musicXml, "utf-8") > MAX_MUSICXML_BYTES || !musicXml.includes("<score-partwise") && !musicXml.includes("<score-timewise")) {
    throw new Error("Erzeugte MusicXML-Ausgabe ist ung\xFCltig oder zu gro\xDF (max. 20 MB).");
  }
  if (/<!ENTITY\b/i.test(musicXml) || /<!DOCTYPE[^>]*\[/i.test(musicXml)) {
    throw new Error("MusicXML enth\xE4lt unzul\xE4ssige XML-Entity- oder DTD-Deklarationen.");
  }
  const outDir = makePrivateTempDir(tempRoot, "scorebridge-out-");
  const outFile = path2.join(outDir, "score.musicxml");
  fs2.writeFileSync(outFile, musicXml, { encoding: "utf-8", mode: 384 });
  return { outDir, outFile };
}
async function runGuidedOfflinePipelineWithOcr(buffer, mimeType, filename, opts) {
  const tStart = Date.now();
  const timingsMs = {};
  const init = initGuidedOmrSession(buffer, mimeType, filename, {
    skipPreviewDataUrl: true
  });
  timingsMs.init = Date.now() - tStart;
  if (!init.systems || init.systems.length === 0) {
    const fallback = runClassicalOfflineOmr(buffer, mimeType, {
      filename,
      clefHint: opts.clef,
      autoQuantize: opts.quantize,
      includeDynamics: opts.dynamics
    });
    return {
      title: fallback.title || filename,
      musicXml: fallback.musicXml,
      ocrUsed: false,
      ocrBudgetExceeded: false,
      timingsMs
    };
  }
  let systems = init.systems;
  let barlines = init.barlines;
  let clefs = init.clefs;
  let keyFifths = init.keyFifths;
  let keyBoxes = init.keyBoxes;
  let timeSignature = init.timeSignature;
  let timeSignatures = init.timeSignatures ?? [];
  let noteheads = init.noteheads;
  let beams = init.beams ?? [];
  let rests = init.rests;
  let arcs = init.arcs ?? [];
  const runStep = (targetStep) => {
    const patch = runGuidedStepDetection({
      sessionId: init.sessionId,
      targetStep,
      systems,
      barlines,
      noteheads,
      beams,
      rests,
      arcs,
      clefs,
      keyFifths,
      keyBoxes,
      timeSignature,
      timeSignatures
    });
    if (patch.systems) systems = patch.systems;
    if (patch.barlines) barlines = patch.barlines;
    if (patch.clefs) clefs = patch.clefs;
    if (patch.keyFifths !== void 0) keyFifths = patch.keyFifths;
    if (patch.keyBoxes) keyBoxes = patch.keyBoxes;
    if (patch.timeSignature) timeSignature = patch.timeSignature;
    if (patch.timeSignatures) timeSignatures = patch.timeSignatures;
    if (patch.noteheads) noteheads = patch.noteheads;
    if (patch.beams) beams = patch.beams;
    if (patch.rests) rests = patch.rests;
    if (patch.arcs) arcs = patch.arcs;
  };
  const tCv = Date.now();
  for (const step of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    runStep(step);
  }
  timingsMs.cvSteps = Date.now() - tCv;
  if (opts.clef !== "auto" && clefs.length > 0) {
    clefs = clefs.map((c) => ({ ...c, clef: opts.clef }));
  }
  let harmonies = init.harmonies ?? [];
  let lyrics = init.lyrics ?? [];
  let ocrUsed = false;
  let ocrBudgetExceeded = false;
  const tessAvail = getLocalTessdataAvailability();
  if (opts.ocr && (tessAvail.deu || tessAvail.eng)) {
    const ocrDeadlineMs = Date.now() + OCR_BUDGET_MS;
    const cached = getOrCreateGuidedCachedSession({ sessionId: init.sessionId });
    const tInstr = Date.now();
    try {
      systems = await detectInstrumentNamesForSystems(
        cached.bin,
        cached.width,
        cached.height,
        systems,
        { language: opts.lyricLang, deadlineMs: ocrDeadlineMs }
      );
      ocrUsed = true;
    } catch {
    }
    timingsMs.instrumentOcr = Date.now() - tInstr;
    let chordSearchBands;
    const tChord = Date.now();
    if (Date.now() < ocrDeadlineMs) {
      try {
        const chordRes = await detectChordSymbolsForSystems(
          cached.bin,
          cached.width,
          cached.height,
          systems,
          {
            clefs,
            keyBoxes,
            timeSignature,
            timeSignatures,
            noteheads,
            rests,
            language: opts.lyricLang,
            deadlineMs: ocrDeadlineMs
          }
        );
        harmonies = chordRes.harmonies;
        chordSearchBands = chordRes.resolvedSearchBands;
        ocrUsed = true;
      } catch {
      }
    } else {
      ocrBudgetExceeded = true;
    }
    timingsMs.chordOcr = Date.now() - tChord;
    const tLyric = Date.now();
    if (Date.now() < ocrDeadlineMs) {
      try {
        const lyricRes = await detectLyricsForSystems(
          cached.bin,
          cached.width,
          cached.height,
          systems,
          {
            clefs,
            keyBoxes,
            timeSignature,
            timeSignatures,
            barlines,
            noteheads,
            beams,
            rests,
            arcs,
            harmonies,
            chordSearchBands,
            language: opts.lyricLang,
            deadlineMs: ocrDeadlineMs
          }
        );
        lyrics = lyricRes.lyrics;
        ocrUsed = true;
      } catch {
      }
    } else {
      ocrBudgetExceeded = true;
    }
    timingsMs.lyricOcr = Date.now() - tLyric;
    if (Date.now() >= ocrDeadlineMs) {
      ocrBudgetExceeded = true;
    }
  }
  const tBuild = Date.now();
  const score = buildFinalScoreFromGuided({
    filename,
    systems,
    barlines,
    noteheads,
    rests,
    arcs,
    clefs,
    keyFifths,
    keyBoxes,
    timeSignature,
    timeSignatures,
    harmonies,
    lyrics
  });
  timingsMs.build = Date.now() - tBuild;
  timingsMs.total = Date.now() - tStart;
  return {
    title: score.title || filename,
    musicXml: score.musicXml,
    ocrUsed,
    ocrBudgetExceeded,
    timingsMs
  };
}
async function main() {
  const scriptDir = getScriptDir();
  process.env.SCOREBRIDGE_PLUGIN_DIR = scriptDir;
  const runtimeCfg = loadRuntimeConfig(scriptDir);
  if (runtimeCfg.tessdataDir && !process.env.SCOREBRIDGE_TESSDATA_DIR) {
    process.env.SCOREBRIDGE_TESSDATA_DIR = runtimeCfg.tessdataDir;
  }
  const tempRoot = resolvePrivateTempRoot(scriptDir, runtimeCfg);
  cleanupStaleOutputDirs(tempRoot);
  let tmpPdfDir = "";
  let outDir = "";
  try {
    const opts = parseCliArgs(process.argv.slice(2), runtimeCfg);
    if (opts.cleanup) {
      const removed = cleanupSingleOutputXml(opts.cleanup, tempRoot);
      writeJsonAndExit({ ok: true, mode: "cleanup", removed }, 0);
    }
    if (opts.setUiLang) {
      saveRuntimeUiLanguage(scriptDir, opts.setUiLang);
      writeJsonAndExit({ ok: true, mode: "set-ui-lang", uiLanguage: opts.setUiLang }, 0);
    }
    const popplerBin = resolvePopplerBinary(scriptDir, runtimeCfg);
    if (opts.check) {
      let popplerAvailable = false;
      if (popplerBin) {
        try {
          await execFileAsync(popplerBin, ["-v"], {
            timeout: 5e3,
            maxBuffer: 512 * 1024,
            windowsHide: true,
            env: getMinimalPopplerEnv()
          });
          popplerAvailable = true;
        } catch {
          popplerAvailable = false;
        }
      }
      const tessdata = getLocalTessdataAvailability(runtimeCfg.tessdataDir);
      const integrity = verifyManifestSha256(scriptDir);
      writeJsonAndExit(
        {
          ok: integrity.ok,
          mode: "check",
          nodeVersion: process.version,
          pluginDir: scriptDir,
          tempDir: tempRoot,
          popplerPath: popplerBin,
          popplerAvailable,
          uiLanguage: runtimeCfg.uiLanguage ?? "en",
          tessdata: { deu: tessdata.deu, eng: tessdata.eng },
          integrity
        },
        integrity.ok ? 0 : 1
      );
    }
    const { realPath, ext } = validateLocalInputFile(opts.input);
    const filename = path2.basename(realPath);
    let buffer;
    let mimeType = "image/png";
    if (ext === ".pdf") {
      if (!popplerBin) {
        throw new Error("Poppler (pdftoppm) wurde nicht gefunden.");
      }
      tmpPdfDir = makePrivateTempDir(tempRoot, "scorebridge-pdf-");
      const tmpPrefix = path2.join(tmpPdfDir, "page");
      const tmpPdfPng = `${tmpPrefix}.png`;
      await execFileAsync(
        popplerBin,
        [
          "-png",
          "-r",
          String(opts.dpi),
          "-f",
          String(opts.page),
          "-l",
          String(opts.page),
          "-singlefile",
          realPath,
          tmpPrefix
        ],
        {
          timeout: 3e4,
          maxBuffer: 4 * 1024 * 1024,
          windowsHide: true,
          env: getMinimalPopplerEnv()
        }
      );
      const pngStat = fs2.statSync(tmpPdfPng);
      if (!pngStat.isFile() || pngStat.size > MAX_INPUT_FILE_BYTES) {
        throw new Error("Gerasterte PDF-Seite \xFCberschreitet das Gr\xF6\xDFenlimit.");
      }
      buffer = fs2.readFileSync(tmpPdfPng);
      assertSafeRasterPngDimensions(buffer);
      mimeType = "image/png";
    } else {
      mimeType = MIME_MAP[ext] || "image/png";
      buffer = fs2.readFileSync(realPath);
    }
    let result;
    if (opts.ocr) {
      const guided = await runGuidedOfflinePipelineWithOcr(buffer, mimeType, filename, opts);
      result = { ...guided, engine: "guided-offline-ocr" };
    } else {
      const fast = runClassicalOfflineOmr(buffer, mimeType, {
        filename,
        clefHint: opts.clef,
        autoQuantize: opts.quantize,
        includeDynamics: opts.dynamics
      });
      result = {
        title: fast.title || filename,
        musicXml: fast.musicXml,
        ocrUsed: false,
        engine: "classical-cv-fast"
      };
    }
    const written = writePrivateMusicXml(result.musicXml, tempRoot);
    outDir = written.outDir;
    await terminateSharedOcrWorkers(1500);
    if (tmpPdfDir) {
      try {
        fs2.rmSync(tmpPdfDir, { recursive: true, force: true });
      } catch {
      }
      tmpPdfDir = "";
    }
    writeJsonAndExit(
      {
        ok: true,
        title: result.title,
        outputXmlPath: written.outFile,
        tempDir: tempRoot,
        ocrUsed: result.ocrUsed,
        ...result.ocrBudgetExceeded ? { ocrBudgetExceeded: true } : {},
        ...result.timingsMs ? { timingsMs: result.timingsMs } : {},
        lyricLang: opts.lyricLang,
        engine: result.engine
      },
      0
    );
  } catch (err) {
    await terminateSharedOcrWorkers(1e3);
    if (outDir) {
      try {
        fs2.rmSync(outDir, { recursive: true, force: true });
      } catch {
      }
    }
    if (tmpPdfDir) {
      try {
        fs2.rmSync(tmpPdfDir, { recursive: true, force: true });
      } catch {
      }
      tmpPdfDir = "";
    }
    writeJsonAndExit(
      { ok: false, error: err instanceof Error ? err.message : "Verarbeitungsfehler." },
      1
    );
  } finally {
    await terminateSharedOcrWorkers(500);
    if (tmpPdfDir) {
      try {
        fs2.rmSync(tmpPdfDir, { recursive: true, force: true });
      } catch {
      }
    }
  }
}
void main();
