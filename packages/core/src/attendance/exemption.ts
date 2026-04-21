
// district exam-exemption risk tracker, tracked year-to-date since skyward's grid has no semester split
export interface AttendanceExemptionConfig {
	absenceThreshold: number;
	covered(courseName: string): boolean;
}

export const ATTENDANCE_EXEMPTION_CONFIG: AttendanceExemptionConfig = {
	absenceThreshold: 7,
	covered: () => true
};
