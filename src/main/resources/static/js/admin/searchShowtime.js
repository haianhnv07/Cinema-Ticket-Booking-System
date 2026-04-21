const API = "/api/showtimes";
const ROOM_API = "/api/theater-rooms";
const ITEMS_PER_PAGE = 10;

let debounceTimer;
let allShowtimes = [];
let currentPage = 1;

function debounceFilter() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => { applyFilter(); }, 400);
}

document.addEventListener("DOMContentLoaded", () => {
    checkSuccessToast();
    loadAll();
    loadRooms();

    const idEle = document.getElementById("filterId");
    const roomEle = document.getElementById("filterRoom");
    const dateEle = document.getElementById("filterDate");
    const keyEle = document.getElementById("filterKeyword");

    if (idEle) idEle.addEventListener("input", debounceFilter);
    if (roomEle) roomEle.addEventListener("change", applyFilter);
    if (dateEle) dateEle.addEventListener("change", applyFilter);
    if (keyEle) keyEle.addEventListener("input", debounceFilter);
});

function resetFilter() {
    document.getElementById("filterId").value = "";
    document.getElementById("filterKeyword").value = "";
    document.getElementById("filterRoom").value = "";
    document.getElementById("filterDate").value = "";
    currentPage = 1;
    applyFilter();
}

async function loadAll() {
    try {
        const token = sessionStorage.getItem("jwtToken");
        const response = await fetch(API, { headers: { "Authorization": "Bearer " + token } });
        if (!response.ok) throw new Error("Cannot load showtimes");

        const data = await response.json();
        allShowtimes = Array.isArray(data) ? data : [];
        currentPage = 1;
        renderTable();
    } catch (error) {
        console.error("Error loading showtimes:", error);
    }
}

async function loadRooms() {
    try {
        const token = sessionStorage.getItem("jwtToken");
        const response = await fetch(ROOM_API, { headers: { "Authorization": "Bearer " + token } });
        if (!response.ok) return;

        const data = await response.json();
        const select = document.getElementById("filterRoom");
        data.forEach((room) => {
            select.innerHTML += `<option value="${room.roomId}">${room.roomName}</option>`;
        });
    } catch (error) {
        console.error("Error loading rooms:", error);
    }
}

async function applyFilter() {
    const id = document.getElementById("filterId").value.trim();
    const room = document.getElementById("filterRoom").value;
    const date = document.getElementById("filterDate").value;
    const keyword = document.getElementById("filterKeyword").value.trim();

    const params = new URLSearchParams();
    if (id) params.append("movieId", id);
    if (room) params.append("roomId", room);
    if (date) params.append("date", date);
    if (keyword) params.append("keyword", keyword);

    try {
        const token = sessionStorage.getItem("jwtToken");
        const response = await fetch(`${API}/search?${params.toString()}`, {
            headers: { "Authorization": "Bearer " + token }
        });
        if (!response.ok) throw new Error("Cannot filter showtimes");

        const data = await response.json();
        allShowtimes = Array.isArray(data) ? data : [];
        currentPage = 1;
        renderTable();
    } catch (error) {
        console.error("Error filtering showtimes:", error);
    }
}

function findConflicts(data) {
    const conflicts = new Set();
    const roomGroups = {};
    const CLEANING_TIME_MS = 15 * 60000;

    data.forEach((showtime) => {
        if (showtime.status !== "ACTIVE") return;
        if (!roomGroups[showtime.theaterRoomId]) roomGroups[showtime.theaterRoomId] = [];
        roomGroups[showtime.theaterRoomId].push(showtime);
    });

    Object.values(roomGroups).forEach((group) => {
        group.sort((a, b) => new Date(a.startTime) - new Date(b.startTime));
        for (let i = 0; i < group.length - 1; i++) {
            const current = group[i];
            const next = group[i + 1];
            const currentEndWithCleaning = new Date(current.endTime).getTime() + CLEANING_TIME_MS;
            const nextStart = new Date(next.startTime).getTime();

            if (currentEndWithCleaning > nextStart) {
                conflicts.add(current.showtimeId);
                conflicts.add(next.showtimeId);
            }
        }
    });

    return conflicts;
}

function renderTable() {
    const tbody = document.getElementById("showtimeTable");
    const tableInfo = document.getElementById("tableInfo");
    if (!tbody) return;

    tbody.innerHTML = "";

    if (!allShowtimes || allShowtimes.length === 0) {
        if (tableInfo) tableInfo.innerText = "Showing 0 showtimes";
        renderPagination(0);
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-5"><i class="fa-solid fa-box-open fs-2 mb-2"></i><br>No showtimes found matching your criteria.</td></tr>`;
        return;
    }

    const sortedShowtimes = [...allShowtimes].sort((a, b) => a.showtimeId - b.showtimeId);
    const conflicts = findConflicts(sortedShowtimes);

    const totalPages = Math.ceil(sortedShowtimes.length / ITEMS_PER_PAGE);
    if (currentPage > totalPages) currentPage = totalPages || 1;

    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = startIndex + ITEMS_PER_PAGE;
    const pageItems = sortedShowtimes.slice(startIndex, endIndex);

    if (tableInfo) {
        tableInfo.innerText = `Showing ${startIndex + 1} to ${Math.min(endIndex, sortedShowtimes.length)} of ${sortedShowtimes.length} showtimes`;
    }

    pageItems.forEach((showtime) => {
        let format = showtime.format;
        let formatBadge = "";
        if (format === "TWO_D") {
            format = "2D";
            formatBadge = "bg-secondary";
        } else if (format === "THREE_D") {
            format = "3D";
            formatBadge = "bg-primary";
        } else {
            format = "IMAX";
            formatBadge = "bg-dark text-warning";
        }

        const statusBadge = showtime.status === "ACTIVE" ? "bg-success" : "bg-danger";
        const isConflict = conflicts.has(showtime.showtimeId);
        const rowClass = isConflict ? "table-danger" : "";
        const conflictWarning = isConflict
            ? `<div class="text-danger mt-1" style="font-size: 0.75rem; font-weight: bold;"><i class="fa-solid fa-triangle-exclamation"></i> WARNING: Schedule conflict / not enough cleaning time.</div>`
            : "";

        tbody.innerHTML += `
            <tr class="${rowClass}">
                <td class="align-middle">
                    <span class="badge bg-light text-secondary border shadow-sm px-2 py-1">ST-ID: #${showtime.showtimeId}</span>
                </td>
                <td class="align-middle">
                    <span class="badge bg-info-subtle text-info border border-info px-2 py-1 mb-1">Movie ID: ${showtime.movieId || "N/A"}</span><br>
                    <span class="fw-bold ${isConflict ? "text-danger" : "text-dark"}">${showtime.movieTitle || "-"}</span>
                    ${conflictWarning}
                </td>
                <td class="fw-semibold text-primary align-middle"><i class="fa-solid fa-door-open me-1"></i>${showtime.theaterRoomName || "-"}</td>
                <td class="text-muted align-middle"><i class="fa-regular fa-clock me-1"></i>${formatDate(showtime.startTime)}</td>
                <td class="text-muted align-middle"><i class="fa-solid fa-flag-checkered me-1"></i>${formatDate(showtime.endTime)}</td>
                <td class="fw-bold text-success align-middle">${formatPrice(showtime.price)} ₫</td>
                <td class="align-middle"><span class="badge ${formatBadge} px-2 py-1">${format}</span></td>
                <td class="align-middle"><span class="badge ${statusBadge} px-2 py-1">${showtime.status}</span></td>
                <td class="text-end pe-4 align-middle">
                    <button class="btn tech-btn tech-btn-outline px-3 py-1 shadow-sm" style="font-size: 0.75rem;" onclick="edit(${showtime.showtimeId})">
                        <i class="fa-solid fa-pen-to-square"></i> Edit
                    </button>
                </td>
            </tr>
        `;
    });

    renderPagination(totalPages);
}

function renderPagination(totalPages) {
    const paginationContainer = document.getElementById("paginationContainer");
    if (!paginationContainer) return;

    paginationContainer.innerHTML = "";
    if (totalPages <= 1) return;

    if (currentPage > 1) {
        paginationContainer.innerHTML += `<li class="page-item"><a class="page-link" href="#" onclick="changePage(${currentPage - 1}); return false;"><i class="fa-solid fa-chevron-left"></i></a></li>`;
    } else {
        paginationContainer.innerHTML += `<li class="page-item disabled"><a class="page-link text-muted"><i class="fa-solid fa-chevron-left"></i></a></li>`;
    }

    for (let i = 1; i <= totalPages; i++) {
        if (i === currentPage) {
            paginationContainer.innerHTML += `<li class="page-item active"><a class="page-link">${i}</a></li>`;
        } else {
            paginationContainer.innerHTML += `<li class="page-item"><a class="page-link" href="#" onclick="changePage(${i}); return false;">${i}</a></li>`;
        }
    }

    if (currentPage < totalPages) {
        paginationContainer.innerHTML += `<li class="page-item"><a class="page-link" href="#" onclick="changePage(${currentPage + 1}); return false;"><i class="fa-solid fa-chevron-right"></i></a></li>`;
    } else {
        paginationContainer.innerHTML += `<li class="page-item disabled"><a class="page-link text-muted"><i class="fa-solid fa-chevron-right"></i></a></li>`;
    }
}

function changePage(page) {
    currentPage = page;
    renderTable();

    const tableSection = document.getElementById("showtimeTable");
    if (tableSection) {
        tableSection.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

function edit(id) {
    window.location.href = `/admin/showtimes/update?id=${id}`;
}

function formatDate(dt) {
    if (!dt) return "";
    const d = new Date(dt);
    return d.toLocaleString("vi-VN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatPrice(price) {
    return new Intl.NumberFormat("vi-VN").format(price);
}

function checkSuccessToast() {
    const message = sessionStorage.getItem("successMessage");
    if (message) {
        if (typeof showToast === "function") {
            showToast(message, "success");
        } else {
            alert(message);
        }
        sessionStorage.removeItem("successMessage");
    }
}
