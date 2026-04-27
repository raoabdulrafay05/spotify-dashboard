// --- Set up Dimensions for Containers ---
function getDimensions(id) {
    const el = document.getElementById(id);
    return { width: el.clientWidth, height: el.clientHeight };
}

const scatterDim = getDimensions('scatter-container');
const barDim = getDimensions('bar-container');
const donutDim = getDimensions('donut-container');
const margin = { top: 20, right: 30, bottom: 50, left: 60 };

// --- Initialize SVGs ---
const scatterSvg = d3.select("#scatter-container").append("svg")
    .append("g").attr("transform", `translate(${margin.left},${margin.top})`);
const scatterXAxisG = scatterSvg.append("g").attr("transform", `translate(0,${scatterDim.height - margin.top - margin.bottom})`);
const scatterYAxisG = scatterSvg.append("g");
const scatterXLabel = scatterSvg.append("text").attr("class", "axis-label").attr("x", (scatterDim.width-margin.left-margin.right)/2).attr("y", scatterDim.height - margin.top - margin.bottom + 40).style("text-anchor", "middle");
scatterSvg.append("text").attr("class", "axis-label").attr("transform", "rotate(-90)").attr("y", -45).attr("x", -(scatterDim.height-margin.top-margin.bottom)/2).style("text-anchor", "middle").text("Loudness (dB)");

const barSvg = d3.select("#bar-container").append("svg")
    .append("g").attr("transform", `translate(${margin.left},${margin.top})`);
const barXAxisG = barSvg.append("g").attr("transform", `translate(0,${barDim.height - margin.top - margin.bottom})`);
const barYAxisG = barSvg.append("g");

const donutSvg = d3.select("#donut-container").append("svg")
    .append("g").attr("transform", `translate(${donutDim.width / 2},${donutDim.height / 2})`);

// State Variables
let globalData = [];
let currentX = "energy";
let currentTarget = "all";
let modeFilter = "all"; // New filter for Donut Connect
let isSorted = false;
let isAbstracted = false;

// Color Scales
const targetColor = d3.scaleOrdinal().domain([0, 1]).range(["#10b981", "#3b82f6"]); // Emerald, Blue
const modeColor = d3.scaleOrdinal().domain(["0", "1"]).range(["#f43f5e", "#8b5cf6"]); // Rose, Violet

const tooltip = d3.select("#tooltip");

// Brush
const brush = d3.brush()
    .extent([[0, 0], [scatterDim.width - margin.left - margin.right, scatterDim.height - margin.top - margin.bottom]])
    .on("brush end", brushed);
const brushG = scatterSvg.append("g").attr("class", "brush").call(brush);
const dotsGroup = scatterSvg.append("g");

// --- Data Loading ---
d3.csv("data.csv").then(data => {
    data.forEach((d, i) => {
        d.id = i;
        d.energy = +d.energy;
        d.valence = +d.valence;
        d.danceability = +d.danceability;
        d.acousticness = +d.acousticness;
        d.loudness = +d.loudness;
        d.tempo = +d.tempo;
        d.target = +d.target;
        d.mode = d.mode; // 1 = Major, 0 = Minor
    });
    
    globalData = data.slice(0, 1500); 

    updateDashboard();

    // Event Listeners
    d3.select("#filter-target").on("change", function() { currentTarget = this.value; updateDashboard(); });
    d3.select("#encode-x").on("change", function() { currentX = this.value; updateDashboard(); });
    d3.select("#btn-sort").on("click", function() { isSorted = !isSorted; updateBar(getFilteredData()); });
    d3.select("#btn-abstract").on("click", function() {
        isAbstracted = !isAbstracted;
        d3.select("#bar-title").text(isAbstracted ? "Avg Tempo by Key" : "Avg Tempo by Artist");
        updateBar(getFilteredData());
    });
});

// Returns data passing both Dropdown & Donut filters
function getFilteredData() {
    return globalData.filter(d => 
        (currentTarget === "all" || d.target == currentTarget) &&
        (modeFilter === "all" || d.mode == modeFilter)
    );
}

function updateDashboard() {
    const data = getFilteredData();
    updateScatter(data);
    updateBar(data);
    updateDonut(data);
}

// --- 1. Scatter Plot ---
function updateScatter(data) {
    const width = scatterDim.width - margin.left - margin.right;
    const height = scatterDim.height - margin.top - margin.bottom;
    const t = d3.transition().duration(500);

    const xScale = d3.scaleLinear().domain([0, d3.max(globalData, d => d[currentX]) * 1.05]).range([0, width]);
    const yScale = d3.scaleLinear().domain([d3.min(globalData, d => d.loudness) - 2, d3.max(globalData, d => d.loudness) + 2]).range([height, 0]);

    scatterXAxisG.transition(t).call(d3.axisBottom(xScale));
    scatterYAxisG.transition(t).call(d3.axisLeft(yScale));
    scatterXLabel.text(currentX.charAt(0).toUpperCase() + currentX.slice(1));

    const circles = dotsGroup.selectAll("circle").data(data, d => d.id);

    circles.join(
        enter => enter.append("circle")
            .attr("cx", d => xScale(d[currentX])).attr("cy", d => yScale(d.loudness))
            .attr("r", 0).attr("fill", d => targetColor(d.target)).attr("opacity", 0.7)
            .call(enter => enter.transition(t).attr("r", 4)),
        update => update.call(update => update.transition(t).attr("cx", d => xScale(d[currentX])).attr("cy", d => yScale(d.loudness))),
        exit => exit.call(exit => exit.transition(t).attr("r", 0).remove())
    );

    // Elaborate (Tooltip) & Select
    dotsGroup.selectAll("circle")
        .on("mouseover", function(event, d) {
            tooltip.style("opacity", 1).style("transform", "translateY(0)")
                .html(`<strong>${d.song_title}</strong>Artist: ${d.artist}<br>Mode: ${d.mode == "1" ? "Major" : "Minor"}<br>${currentX}: ${d[currentX]}`)
                .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
        })
        .on("mouseout", () => tooltip.style("opacity", 0).style("transform", "translateY(10px)"))
        .on("click", function() {
            dotsGroup.selectAll("circle").classed("selected", false);
            d3.select(this).classed("selected", true).raise();
        });
}

// Brush logic (Connects to Bar and Donut)
function brushed(event) {
    const selection = event.selection;
    if (!selection) {
        dotsGroup.selectAll("circle").attr("opacity", 0.7);
        updateBar(getFilteredData());
        updateDonut(getFilteredData());
        return;
    }

    const [[x0, y0], [x1, y1]] = selection;
    const currentData = getFilteredData();
    const width = scatterDim.width - margin.left - margin.right;
    const height = scatterDim.height - margin.top - margin.bottom;
    
    const xScale = d3.scaleLinear().domain([0, d3.max(globalData, d => d[currentX]) * 1.05]).range([0, width]);
    const yScale = d3.scaleLinear().domain([d3.min(globalData, d => d.loudness) - 2, d3.max(globalData, d => d.loudness) + 2]).range([height, 0]);

    const brushedData = currentData.filter(d => {
        const cx = xScale(d[currentX]);
        const cy = yScale(d.loudness);
        return x0 <= cx && cx <= x1 && y0 <= cy && cy <= y1;
    });

    dotsGroup.selectAll("circle").attr("opacity", d => {
        const cx = xScale(d[currentX]); const cy = yScale(d.loudness);
        return (x0 <= cx && cx <= x1 && y0 <= cy && cy <= y1) ? 1 : 0.05;
    });

    updateBar(brushedData);
    updateDonut(brushedData);
}

// --- 2. Bar Chart ---
function updateBar(data) {
    if (data.length === 0) { barSvg.selectAll(".bar").remove(); return; }
    const width = barDim.width - margin.left - margin.right;
    const height = barDim.height - margin.top - margin.bottom;

    let rollup = isAbstracted 
        ? d3.rollups(data, v => d3.mean(v, d => d.tempo), d => d.key)
        : d3.rollups(data, v => d3.mean(v, d => d.tempo), d => d.artist);
    
    let processedData = Array.from(rollup, ([category, value]) => ({category, value}));
    if (!isAbstracted) processedData = processedData.slice(0, 10); // Top 10

    if (isSorted) processedData.sort((a, b) => d3.descending(a.value, b.value));
    else processedData.sort((a, b) => d3.ascending(a.category, b.category));

    const xScale = d3.scaleBand().domain(processedData.map(d => d.category)).range([0, width]).padding(0.2);
    const yScale = d3.scaleLinear().domain([0, d3.max(processedData, d => d.value)]).range([height, 0]);

    barXAxisG.transition().duration(500).call(d3.axisBottom(xScale))
        .selectAll("text").attr("transform", "rotate(-45)").style("text-anchor", "end").attr("dx", "-0.8em").attr("dy", "0.15em");
    barYAxisG.transition().duration(500).call(d3.axisLeft(yScale));

    const bars = barSvg.selectAll(".bar").data(processedData, d => d.category);
    bars.join(
        enter => enter.append("rect").attr("class", "bar").attr("x", d => xScale(d.category)).attr("y", height).attr("width", xScale.bandwidth()).attr("height", 0).attr("fill", "var(--color-primary)").call(e => e.transition().duration(500).attr("y", d => yScale(d.value)).attr("height", d => height - yScale(d.value))),
        update => update.call(u => u.transition().duration(500).attr("x", d => xScale(d.category)).attr("y", d => yScale(d.value)).attr("width", xScale.bandwidth()).attr("height", d => height - yScale(d.value))),
        exit => exit.call(e => e.transition().duration(500).attr("y", height).attr("height", 0).remove())
    );
}

// --- 3. Donut Chart (Mode Proportion) ---
function updateDonut(data) {
    const radius = Math.min(donutDim.width, donutDim.height) / 2 - 20;
    
    // Group by mode
    let counts = {"1": 0, "0": 0}; 
    data.forEach(d => { if (counts[d.mode] !== undefined) counts[d.mode]++; });
    const pieData = Object.entries(counts).map(([key, value]) => ({key, value}));

    const pie = d3.pie().value(d => d.value).sort(null);
    const arc = d3.arc().innerRadius(radius * 0.5).outerRadius(radius);

    const arcs = donutSvg.selectAll(".arc").data(pie(pieData), d => d.data.key);

    const enterArcs = arcs.enter().append("g").attr("class", "arc");
    
    enterArcs.append("path")
        .attr("d", arc)
        .attr("fill", d => modeColor(d.data.key))
        .each(function(d) { this._current = d; }) // Store initial angles for smooth transitions later if needed
        .on("click", function(event, d) {
            // CONNECT INTERACTION: Click slice to filter the whole dashboard
            if (modeFilter === d.data.key) {
                modeFilter = "all"; // Toggle off
                d3.selectAll(".arc path").attr("opacity", 1);
            } else {
                modeFilter = d.data.key; // Toggle on
                d3.selectAll(".arc path").attr("opacity", 0.3);
                d3.select(this).attr("opacity", 1);
            }
            updateDashboard();
        })
        .on("mouseover", function(event, d) {
            tooltip.style("opacity", 1).style("transform", "translateY(0)")
                .html(`<strong>${d.data.key == "1" ? "Major Mode" : "Minor Mode"}</strong>Count: ${d.data.value}`)
                .style("left", (event.pageX + 15) + "px").style("top", (event.pageY - 28) + "px");
        })
        .on("mouseout", () => tooltip.style("opacity", 0));

    // Update existing paths
    arcs.select("path").transition().duration(500).attr("d", arc);
    
    arcs.exit().remove();
}