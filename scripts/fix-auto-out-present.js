import connectToDatabase from '../lib/mongodb.js';
import Attendance from '../models/Attendance.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const apply = args.includes('--apply');

if (dryRun === apply || args.some((arg) => !['--dry-run', '--apply'].includes(arg))) {
  throw new Error('Specify exactly one mode: --dry-run or --apply.');
}

const query = {
  $and: [
    {
      $or: [
        { autoMarkOut: true },
        { autoCheckout: true },
        { markOutType: { $in: ['Auto-Out', 'Auto Mark-Out', 'AUTO_OUT', 'AUTO'] } },
        { outType: { $in: ['Auto-Out', 'Auto Mark-Out', 'AUTO_OUT', 'AUTO'] } },
        { markOutPlantName: 'Auto-Out' },
        { status: { $in: ['AUTO_COMPLETED', 'AUTO OUT'] } },
      ],
    },
    { status: { $nin: ['PRESENT', 'Present'] } },
    {
      $nor: [
        { markOutType: { $in: ['AUTO-APPROVED', 'AUTO_APPROVED', 'Auto-Approved'] } },
        { outType: { $in: ['AUTO-APPROVED', 'AUTO_APPROVED', 'Auto-Approved'] } },
      ],
    },
    { approvalStatus: { $nin: ['APPROVED', 'approved', 'Approved'] } },
    { approved: { $nin: [true, 'true'] } },
  ],
};

await connectToDatabase();

if (dryRun) {
  const count = await Attendance.collection.countDocuments(query);
  console.log(`${count} old auto-out record(s) would be changed to Present with 08:00 working hours.`);
} else {
  const result = await Attendance.collection.updateMany(query, {
    $set: { status: 'Present', workingMinutes: 480, hours: 8 },
  });
  console.log(`${result.modifiedCount} old auto-out record(s) changed to Present with 08:00 working hours.`);
}

await Attendance.db.close();
