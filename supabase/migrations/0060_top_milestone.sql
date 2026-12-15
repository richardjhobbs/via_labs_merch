-- Top of production sample as a milestone on the critical path, after cutting and before inline QC.
-- Orders made before this have no TOP row; it is added when a person requests a TOP round on the order.
alter type merch.milestone_key add value if not exists 'top' after 'cut';
