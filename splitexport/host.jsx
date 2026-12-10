// ExtendScript side of Split Export (runs inside Premiere Pro).
// A group = a run of video clips with no gap between them (stacked DVR / logos / titles
// are part of it); every gap on the timeline starts a new group (one export each).
// Adjustment layers don't count: one laid over the whole edit would otherwise merge every group.
// They still show in the exports, since each export renders the whole sequence over its range.
var PC_TICKS = 254016000000;

function pc_q(s) {
    s = String(s);
    return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n\t]/g, ' ') + '"';
}

// Premiere 14+ says so itself; older ones: no media file and the default name (English, French, German,
// Spanish, Italian, Portuguese)
var PC_ADJ_NAME = /^(adjustment layer|calque d[\u2019']effets|einstellungsebene|capa de ajuste|livello di regolazione|camada de ajuste)/i;
function pc_isAdj(it) {
    try { if (typeof it.isAdjustmentLayer === 'function') return it.isAdjustmentLayer() === true; } catch (e) {}
    try {
        var pi = it.projectItem;
        return !!pi && String(pi.getMediaPath()) === '' && PC_ADJ_NAME.test(String(pi.name));
    } catch (e2) {}
    return false;
}

// Find the clip groups in the active sequence, as JSON.
function pc_blocks() {
    var seq = app.project.activeSequence;
    if (!seq) return '{"error":"Open a sequence first."}';

    var items = [];
    var vt = seq.videoTracks;
    for (var t = 0; t < vt.numTracks; t++) {
        var clips = vt[t].clips;
        for (var c = 0; c < clips.numItems; c++) {
            var it = clips[c];
            var off = false;
            try { off = it.disabled === true; } catch (e) {}
            if (off || pc_isAdj(it)) continue;
            items.push({ s: Number(it.start.ticks), e: Number(it.end.ticks), name: String(it.name), t: t });
        }
    }
    items.sort(function (a, b) { return a.s - b.s || a.t - b.t; });

    var blocks = [];
    for (var i = 0; i < items.length; i++) {
        var x = items[i], last = blocks.length ? blocks[blocks.length - 1] : null;
        if (last && x.s <= last.e) {
            if (x.e > last.e) last.e = x.e;
            if (x.t < last.t) { last.t = x.t; last.name = x.name; }
            last.items.push(x);
        } else {
            blocks.push({ s: x.s, e: x.e, name: x.name, t: x.t, sel: false, items: [x] });
        }
    }
    // the clips a group is made of: the ones on its lowest track, in timeline order (DVR / logos above are left out)
    for (var bi = 0; bi < blocks.length; bi++) {
        var bl = blocks[bi], names = [];
        for (var k2 = 0; k2 < bl.items.length; k2++) {
            if (bl.items[k2].t === bl.t) names.push(bl.items[k2].name);
        }
        bl.names = names;
    }

    // which groups hold a selected clip (video or audio)
    var anySel = false;
    try {
        var sel = seq.getSelection();
        for (var k = 0; k < sel.length; k++) {
            if (pc_isAdj(sel[k])) continue;
            var ss = Number(sel[k].start.ticks), se = Number(sel[k].end.ticks);
            for (var b = 0; b < blocks.length; b++) {
                if (ss < blocks[b].e && se > blocks[b].s) { blocks[b].sel = true; anySel = true; }
            }
        }
    } catch (e) {}

    var projDir = '', projName = '';
    try { projDir = File(app.project.path).parent.fsName; } catch (e) {}
    try { projName = String(app.project.name).replace(/\.prproj$/i, ''); } catch (e) {}

    var out = '{"seq":' + pc_q(seq.name) + ',"id":' + pc_q(seq.sequenceID) + ',"proj":' + pc_q(projName) +
              ',"tpf":' + Number(seq.timebase) + ',"projDir":' + pc_q(projDir) +
              ',"anySel":' + anySel + ',"blocks":[';
    for (var j = 0; j < blocks.length; j++) {
        if (j) out += ',';
        var nm = [];
        for (var q = 0; q < blocks[j].names.length; q++) nm.push(pc_q(blocks[j].names[q]));
        out += '{"start":' + pc_q(blocks[j].s) + ',"end":' + pc_q(blocks[j].e) +
               ',"name":' + pc_q(blocks[j].name) + ',"names":[' + nm.join(',') + '],"sel":' + blocks[j].sel + '}';
    }
    return out + ']}';
}

function pc_getIO(seq) {
    var i = '', o = '';
    try { i = seq.getInPointAsTime().ticks; o = seq.getOutPointAsTime().ticks; } catch (e) {
        i = String(Math.round(Number(seq.getInPoint()) * PC_TICKS));
        o = String(Math.round(Number(seq.getOutPoint()) * PC_TICKS));
    }
    return [String(i), String(o)];
}

// Set the in or out point to a tick value, whichever form this Premiere accepts.
// Premiere keeps In/Out at audio-sample precision (1/48000 s, rounded down), so the read-back
// can be a few microseconds off: anything within a quarter frame is the right frame.
function pc_setIO(seq, which, ticks) {
    var set = which === 'in' ? 'setInPoint' : 'setOutPoint';
    var idx = which === 'in' ? 0 : 1;
    var tol = (Number(seq.timebase) || 8475667200) / 4;
    var tries = [
        function (v) { seq[set](String(v)); },
        function (v) { var t = new Time(); t.ticks = String(v); seq[set](t); },
        function (v) { seq[set](Number(v) / PC_TICKS); }
    ];
    for (var k = 0; k < tries.length; k++) {
        try { tries[k](ticks); } catch (e) { continue; }
        var got = Number(pc_getIO(seq)[idx]);
        if (Math.abs(got - Number(ticks)) > tol) continue;
        // That rounding down can leave the In a hair before the group's first frame (the export then starts
        // with the black frame before it) and the Out a hair before its last frame's end (the export then drops
        // that frame). One sample later is still the same frame boundary.
        if (got < Number(ticks)) {
            try { tries[k](Number(ticks) + PC_TICKS / 48000); } catch (e) {}
        }
        return true;
    }
    return false;
}

function pc_saveIO() {
    var seq = app.project.activeSequence;
    if (!seq) return '{"error":"No active sequence."}';
    var io = pc_getIO(seq);
    return '{"in":' + pc_q(io[0]) + ',"out":' + pc_q(io[1]) + '}';
}

function pc_restoreIO(inT, outT) {
    var seq = app.project.activeSequence;
    if (!seq) return 'no sequence';
    // out first, so the in point never lands after the old out point
    pc_setIO(seq, 'out', outT);
    pc_setIO(seq, 'in', inT);
    pc_setIO(seq, 'out', outT);
    return 'ok';
}

// Export one group straight from Premiere (no Media Encoder). Blocks Premiere while it runs.
function pc_export(seqId, startT, endT, outPath, presetPath) {
    var seq = app.project.activeSequence;
    if (!seq || seq.sequenceID !== seqId) return '{"error":"The active sequence changed."}';
    if (!File(presetPath).exists) return '{"error":"Preset not found: ' + presetPath.replace(/"/g, "'") + '"}';

    // move out first when going later in the timeline, in first otherwise
    var io = pc_getIO(seq);
    var okIn, okOut;
    if (Number(startT) >= Number(io[1])) { okOut = pc_setIO(seq, 'out', endT); okIn = pc_setIO(seq, 'in', startT); }
    else { okIn = pc_setIO(seq, 'in', startT); okOut = pc_setIO(seq, 'out', endT); }
    if (!okIn || !okOut) {
        io = pc_getIO(seq);
        return '{"error":"Could not set In/Out (got ' + io[0] + ' / ' + io[1] + ')."}';
    }

    var res;
    try { res = seq.exportAsMediaDirect(outPath, presetPath, app.encoder.ENCODE_IN_TO_OUT); }
    catch (e) { return '{"error":' + pc_q('Export failed: ' + e) + '}'; }

    io = pc_getIO(seq);
    return '{"result":' + pc_q(res) + ',"exists":' + File(outPath).exists +
           ',"in":' + pc_q(io[0]) + ',"out":' + pc_q(io[1]) + '}';
}
