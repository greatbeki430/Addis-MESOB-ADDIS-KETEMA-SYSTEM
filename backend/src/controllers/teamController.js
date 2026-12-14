// backend/src/controllers/teamController.js
const Team = require("../models/Team");
const User = require("../models/User");
const Meeting = require("../models/Meeting");

const SPLIT_MIN = 8; // "more than 7" members, leader included

const populateTeam = (query) =>
  query
    .populate("leader", "name email role profilePhotoUrl")
    .populate("members", "name email role")
    .populate("createdBy", "name email");

const memberIdsOf = (team) => [
  ...new Set([team.leader, ...team.members].filter(Boolean).map(String)),
];

// Create Team
const createTeam = async (req, res) => {
  try {
    const { name, department, leader, members = [] } = req.body;

    // ✅ Use the provided leader ID, fallback to creator if not provided
    const leaderId = leader || req.user._id;

    // ✅ Verify the leader exists
    const leaderUser = await User.findById(leaderId);
    if (!leaderUser) {
      return res.status(404).json({ message: "Leader not found" });
    }

    // ✅ Check if the selected leader is already leading another team
    const existingLeaderTeam = await Team.findOne({ leader: leaderId });
    if (existingLeaderTeam) {
      return res.status(400).json({
        message: `User "${leaderUser.name}" is already a leader of team "${existingLeaderTeam.name}". A user can only lead one team.`,
      });
    }

    // ✅ Create team WITH createdBy
    const team = await Team.create({
      name,
      leader: leaderId,
      department: department || "",
      members: [leaderId, ...members],
      createdBy: req.user._id,
    });

    // ✅ Update the leader's team field
    await User.findByIdAndUpdate(leaderId, { team: team._id });

    // ✅ Update any members' team field (excluding leader since already updated)
    const memberIds = members.filter(
      (id) => id.toString() !== leaderId.toString(),
    );
    if (memberIds.length > 0) {
      await User.updateMany({ _id: { $in: memberIds } }, { team: team._id });
    }

    res.status(201).json(await populateTeam(Team.findById(team._id)));
  } catch (error) {
    console.error("Error creating team:", error);
    res.status(500).json({ message: error.message });
  }
};

// Get all teams
const getTeams = async (req, res) => {
  try {
    res.json(await populateTeam(Team.find()));
  } catch (error) {
    console.error("Error fetching teams:", error);
    res.status(500).json({ message: error.message });
  }
};

// Get ONLY the teams the signed-in user may use for the Peer Forum.
//   • superadmin / admin → every team (except split general teams)
//   • leader             → the team they lead and/or the team on their profile
//   • employee           → 403
const getMyTeams = async (req, res) => {
  try {
    const role = req.user.role;

    if (role === "employee") {
      return res.status(403).json({
        message: "Peer Forum is only available to Team Leaders and above",
        code: "INSUFFICIENT_ROLE",
      });
    }

    const filter = { isSplit: { $ne: true } };
    if (role === "leader") {
      const or = [{ leader: req.user._id }];
      if (req.user.team) or.push({ _id: req.user.team });
      filter.$or = or;
    }

    const teams = await Team.find(filter)
      .populate("leader", "name email role profilePhotoUrl")
      .populate("members", "name email role")
      .sort({ name: 1 });

    // Self-heal: link a leader who has no team on their profile
    if (role === "leader" && !req.user.team && teams.length > 0) {
      await User.updateOne({ _id: req.user._id }, { team: teams[0]._id });
    }

    res.json(teams);
  } catch (error) {
    console.error("Error fetching my teams:", error);
    res.status(500).json({ message: error.message });
  }
};

// Get team by ID
const getTeamById = async (req, res) => {
  try {
    const team = await populateTeam(Team.findById(req.params.id));
    if (!team) return res.status(404).json({ message: "Team not found" });
    res.json(team);
  } catch (error) {
    console.error("Error fetching team:", error);
    res.status(500).json({ message: error.message });
  }
};

// Update team
const updateTeam = async (req, res) => {
  try {
    const { name, department, leader, members } = req.body;
    const team = await Team.findById(req.params.id);

    if (!team) {
      return res.status(404).json({ message: "Team not found" });
    }

    if (team.isSplit && (leader || members?.length)) {
      return res.status(400).json({
        message:
          "This team is split. Edit its two sub-teams, or merge them first.",
      });
    }

    const oldName = team.name;

    // Update team details
    if (name) team.name = name;
    if (department) team.department = department;

    // ✅ guard against team.leader being undefined
    const currentLeaderId = team.leader ? team.leader.toString() : null;

    if (leader && leader !== currentLeaderId) {
      const existingLeaderTeam = await Team.findOne({
        leader: leader,
        _id: { $ne: team._id },
      });
      if (existingLeaderTeam) {
        const newLeaderUser = await User.findById(leader);
        return res.status(400).json({
          message: `User "${newLeaderUser?.name || "Unknown"}" is already a leader of team "${existingLeaderTeam.name}". A user can only lead one team.`,
        });
      }

      const oldLeaderId = team.leader;
      team.leader = leader;
      await User.findByIdAndUpdate(leader, { team: team._id });

      // ✅ Only push old leader back if there was one
      if (oldLeaderId && !team.members.includes(oldLeaderId)) {
        team.members.push(oldLeaderId);
        await User.findByIdAndUpdate(oldLeaderId, { team: team._id });
      }
    }

    // Update members
    if (members && !team.isSplit) {
      const currentLeaderIdStr = team.leader ? team.leader.toString() : null;
      const oldMemberIds = team.members.filter(
        (id) =>
          !members.includes(id.toString()) &&
          id.toString() !== currentLeaderIdStr,
      );
      if (oldMemberIds.length > 0) {
        await User.updateMany(
          { _id: { $in: oldMemberIds } },
          { $unset: { team: "" } },
        );
      }

      const newMemberIds = members.filter(
        (id) =>
          !team.members.includes(id) && id.toString() !== currentLeaderIdStr,
      );
      if (newMemberIds.length > 0) {
        await User.updateMany(
          { _id: { $in: newMemberIds } },
          { team: team._id },
        );
      }

      team.members = members;
    }

    await team.save();

    // Renaming the general team renames the prefix of its sub-teams
    if (team.isSplit && team.name !== oldName) {
      const subs = await Team.find({ parentTeam: team._id });
      for (const sub of subs) {
        if (sub.name.startsWith(oldName)) {
          sub.name = team.name + sub.name.slice(oldName.length);
          await sub.save();
        }
      }
    }

    res.json(await populateTeam(Team.findById(team._id)));
  } catch (error) {
    console.error("Error updating team:", error);
    res.status(500).json({ message: error.message });
  }
};

// Delete team
const deleteTeam = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team) {
      return res.status(404).json({ message: "Team not found" });
    }

    if (team.isSplit || team.parentTeam) {
      return res.status(400).json({
        message: "Merge the sub-teams back before deleting.",
      });
    }

    await User.updateMany(
      { _id: { $in: team.members } },
      { $unset: { team: "" } },
    );

    await team.deleteOne();
    res.json({ message: "Team deleted successfully" });
  } catch (error) {
    console.error("Error deleting team:", error);
    res.status(500).json({ message: error.message });
  }
};

// Split a team of 8+ into two sub-teams
// body: { groups: [{ name, leader, members: [ids] } x2], force }
const splitTeam = async (req, res) => {
  const fail = (message, status = 400, code) =>
    res.status(status).json({ message, code });
  try {
    const team = await Team.findById(req.params.id);
    if (!team) return fail("Team not found", 404);
    if (team.isSplit || team.parentTeam) return fail("Team is already split");

    const all = memberIdsOf(team);
    if (all.length < SPLIT_MIN) {
      return fail(`Only teams with ${SPLIT_MIN} or more members can be split`);
    }

    const groups = req.body.groups;
    if (!Array.isArray(groups) || groups.length !== 2) {
      return fail("Two groups are required");
    }
    const ids = groups.map((g) => [...new Set((g.members || []).map(String))]);
    const flat = [...ids[0], ...ids[1]];
    if (
      flat.length !== all.length ||
      new Set(flat).size !== all.length ||
      !flat.every((id) => all.includes(id))
    ) {
      return fail("Every member must be in exactly one group");
    }
    if (Math.abs(ids[0].length - ids[1].length) > 1) {
      return fail("The two groups must be equal, or differ by one");
    }
    if (!groups.every((g, i) => ids[i].includes(String(g.leader)))) {
      return fail("Each group needs a leader from its own members");
    }
    const names = groups.map(
      (g, i) => `${team.name} – ${String(g.name || "").trim() || "AB"[i]}`,
    );
    if (names[0] === names[1]) return fail("Sub-team names must be different");

    const leaders = groups.map((g) => String(g.leader));
    const busy = await Team.findOne({
      leader: { $in: leaders },
      _id: { $ne: team._id },
    });
    if (busy) return fail(`A chosen leader already leads "${busy.name}"`);

    const pending = await Meeting.exists({
      team: team._id,
      status: { $in: ["in_progress", "auto_saved", "expired"] },
    });
    if (pending && !req.body.force) {
      return fail("This team has pending reports", 409, "PENDING_REPORTS");
    }

    const promoted = await User.find({
      _id: { $in: leaders },
      role: "employee",
    }).distinct("_id");

    const subs = await Team.insertMany(
      groups.map((g, i) => ({
        name: names[i],
        leader: g.leader,
        members: ids[i],
        department: team.department,
        createdBy: req.user._id,
        parentTeam: team._id,
      })),
    );
    for (const sub of subs) {
      await User.updateMany({ _id: { $in: sub.members } }, { team: sub._id });
    }
    await User.updateMany({ _id: { $in: promoted } }, { role: "leader" });

    team.originalLeader = team.leader;
    team.leader = undefined;
    team.members = [];
    team.isSplit = true;
    team.promotedUsers = promoted;
    await team.save();

    res.status(201).json(subs);
  } catch (error) {
    console.error("Error splitting team:", error);
    res.status(500).json({ message: error.message });
  }
};

// Merge the two sub-teams back into the general team
const mergeTeam = async (req, res) => {
  try {
    const team = await Team.findById(req.params.id);
    if (!team || !team.isSplit) {
      return res.status(400).json({ message: "This team is not split" });
    }

    const subs = await Team.find({ parentTeam: team._id });
    const subIds = subs.map((s) => s._id);
    const all = [...new Set(subs.flatMap(memberIdsOf))];

    team.members = all;
    team.leader = all.includes(String(team.originalLeader))
      ? team.originalLeader
      : subs[0]?.leader;

    await User.updateMany({ _id: { $in: all } }, { team: team._id });
    await User.updateMany(
      {
        _id: { $in: team.promotedUsers, $ne: team.leader },
        role: "leader",
      },
      { role: "employee" },
    );
    // Keep sub-team reports reachable (their teamName stays unchanged)
    await Meeting.updateMany({ team: { $in: subIds } }, { team: team._id });
    await Team.deleteMany({ _id: { $in: subIds } });

    team.isSplit = false;
    team.originalLeader = undefined;
    team.promotedUsers = [];
    await team.save();

    res.json(await populateTeam(Team.findById(team._id)));
  } catch (error) {
    console.error("Error merging team:", error);
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createTeam,
  getTeams,
  getMyTeams,
  getTeamById,
  updateTeam,
  deleteTeam,
  splitTeam,
  mergeTeam,
};
